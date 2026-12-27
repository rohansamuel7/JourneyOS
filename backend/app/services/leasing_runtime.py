import asyncio

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.agent.leasing_bounds import LeasingBudget
from app.agent.leasing_copy import NO_MATCH_REPLY, LeasingCopyResponse, grounded_offer_message
from app.context.leasing import retrieve_leasing_context
from app.models import AgentRun, Apartment, Interaction, Prospect
from app.services.errors import DomainError
from app.services.journeys import append_audit
from app.services.leasing_offers import copy_request, create_offer, leasing_journey
from app.services.leasing_runs import claim_run, finish_run, saved_event

YES_REPLY = (
    "The message is saved, but it changed nothing. Save a yes to an open offer with the answer "
    "buttons. If the offer has run out, prepare a new one first."
)
OTHER_REPLY = (
    "The message is saved, but it changed nothing. Only a clear no, or a concern about the rent, "
    "the bedrooms or the location, turns a message into a new offer."
)


async def execute_leasing(
    store,
    scope,
    *,
    event_id,
    journey_id,
    prospect_id,
    message,
    adapter,
    clock,
    operation=None,
    expected_version=None,
):
    if getattr(adapter, "is_live", False):
        from app.services.live_workflow_leasing import execute_live_leasing

        return await execute_live_leasing(
            store,
            scope,
            event_id=event_id,
            journey_id=journey_id,
            prospect_id=prospect_id,
            message=message,
            adapter=adapter,
            clock=clock,
            operation=operation,
            expected_version=expected_version,
        )
    budget = LeasingBudget()
    initial, is_new, claimed = claim_run(
        store,
        scope,
        event_id=event_id,
        journey_id=journey_id,
        prospect_id=prospect_id,
        message=message,
        operation=operation,
        expected_version=expected_version,
        budget=budget,
        at=clock(),
        clock=clock,
    )
    if not is_new:
        result = saved_event(store, scope, event_id, clock=clock)
        return result, 202 if result["run_status"] == "RUNNING" else 200
    evidence, fallback, offer_id = [], None, None
    try:
        if not claimed["process_rejection"]:
            return finish_run(
                store,
                scope,
                initial,
                outcome="CONFIRMATION_REQUIRED" if claimed["confirmation"] else "NEEDS_REVIEW",
                reply=YES_REPLY if claimed["confirmation"] else OTHER_REPLY,
                clock=clock,
                budget=budget,
            ), 201
        budget.tool()
        with store.session(remaining_seconds=budget.remaining()) as session:
            context = retrieve_leasing_context(session, scope, journey_id, at=clock())
            journey = leasing_journey(session, scope, journey_id)
            if journey.version != claimed["version"]:
                raise DomainError("STALE_VERSION", "Journey changed during context retrieval.")
            budget.tool()
            matches = context["alternatives"]
            evidence.append({"context": context})
            selected_id = (
                operation["apartment_id"]
                if operation
                else (matches["items"][0]["apartment"]["id"] if matches["items"] else None)
            )
            selected = next(
                (x for x in matches["items"] if x["apartment"]["id"] == selected_id), None
            )
            if selected_id and selected is None:
                raise DomainError(
                    "INELIGIBLE_APARTMENT", "Selection is not in the eligible alternatives."
                )
            if selected:
                apartment = scope.get(session, Apartment, selected_id)
                prospect = scope.get(session, Prospect, prospect_id)
                request = copy_request(prospect, apartment)
                apartment_version, prospect_version = apartment.version, prospect.version
        with store.session(write=True, remaining_seconds=budget.remaining()) as session:
            interaction = scope.get(session, Interaction, initial["interaction_id"])
            run = scope.get(session, AgentRun, initial["run_id"])
            run.evidence_json = evidence
            journey = leasing_journey(session, scope, journey_id)
            for kind, details in (
                ("CONTEXT_RETRIEVED", {"truncated": context["truncated"]}),
                (
                    "MATCHING_EXECUTED",
                    {"total": matches["total"], "exclusions": matches["exclusions"]},
                ),
            ):
                append_audit(
                    session,
                    scope,
                    journey,
                    interaction,
                    kind=kind,
                    at=clock(),
                    run_id=run.id,
                    result_json=details,
                )
            if selected:
                append_audit(
                    session,
                    scope,
                    journey,
                    interaction,
                    kind="ALTERNATIVE_SELECTED",
                    at=clock(),
                    run_id=run.id,
                    result_json={"apartment_id": selected_id, "rationale": selected["rationale"]},
                )
        if selected is None:
            return finish_run(
                store,
                scope,
                initial,
                outcome="NO_ELIGIBLE_ALTERNATIVE",
                reply=NO_MATCH_REPLY,
                clock=clock,
                budget=budget,
                evidence=evidence,
            ), 201
        model_payload = request.model_dump(mode="json")
        evidence.append({"model_request": model_payload})
        timeout = budget.reserve_model(model_payload)
        with store.session(write=True, remaining_seconds=budget.remaining()) as session:
            run = scope.get(session, AgentRun, initial["run_id"])
            run.evidence_json, run.limits_json = evidence, budget.snapshot()
        try:
            draft = await asyncio.wait_for(adapter.leasing_offer(request), timeout=timeout)
            draft = LeasingCopyResponse.model_validate(draft)
            if (
                draft.apartment_id != request.apartment_id
                or draft.rent_cents != request.rent_cents
                or draft.message != grounded_offer_message(request)
                or len(draft.model_dump_json().encode("utf-8")) > 1000
            ):
                raise ValueError("Ungrounded mock offer copy.")
            message_text = draft.message
        except (ValidationError, ValueError, TypeError):
            fallback, message_text = "MODEL_INVALID", grounded_offer_message(request)
        except TimeoutError:
            fallback, message_text = "MODEL_TIMEOUT", grounded_offer_message(request)
        except Exception:
            # Persist a safe failure code; provider exception text must never reach storage/UI.
            fallback, message_text = "MODEL_UNAVAILABLE", grounded_offer_message(request)
        budget.tool(mutating=True)
        with store.session(write=True, remaining_seconds=budget.remaining()) as session:
            interaction = scope.get(session, Interaction, initial["interaction_id"])
            run = scope.get(session, AgentRun, initial["run_id"])
            budget.remaining()
            if run.status != "RUNNING" or clock() >= run.deadline_at:
                raise DomainError(
                    "RUN_TIMEOUT", "Execution deadline passed before the offer write."
                )
            journey = leasing_journey(session, scope, journey_id)
            append_audit(
                session,
                scope,
                journey,
                interaction,
                kind="OFFER_GENERATED",
                at=clock(),
                actor_kind="AGENT" if fallback is None else "POLICY",
                run_id=run.id,
                result_json={
                    "source": "MOCK" if fallback is None else "FALLBACK",
                    "error": fallback,
                },
            )
            offer = create_offer(
                session,
                scope,
                interaction,
                run,
                request=request,
                expected_version=claimed["version"],
                apartment_version=apartment_version,
                prospect_version=prospect_version,
                rationale=selected["rationale"],
                message=message_text,
                at=clock(),
            )
            offer_id = offer.id
            interaction.saved_result_json = {
                **initial,
                "offer_id": offer_id,
                "outcome": "OFFER_CREATED",
                "reply": message_text,
            }
        return finish_run(
            store,
            scope,
            initial,
            outcome="OFFER_CREATED",
            reply=message_text,
            clock=clock,
            budget=budget,
            evidence=evidence,
            error=fallback,
            offer_id=offer_id,
        ), 201
    except SQLAlchemyError:
        raise
    except DomainError as error:
        return finish_run(
            store,
            scope,
            initial,
            outcome="NEEDS_REVIEW",
            reply=(
                "Leasing could not finish. Review saved actions and refresh before another event."
            ),
            clock=clock,
            budget=budget,
            evidence=evidence,
            error=error.code,
            failed=True,
        ), 201
