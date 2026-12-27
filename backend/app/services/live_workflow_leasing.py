from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.agent.leasing_bounds import LeasingBudget
from app.agent.leasing_copy import NO_MATCH_REPLY, grounded_offer_message
from app.agent.live_tools import LiveTool
from app.context.leasing import retrieve_leasing_context
from app.models import AgentRun, Apartment, AuditEvent, Interaction, LeasingOffer, Prospect
from app.services.errors import DomainError
from app.services.journeys import append_audit
from app.services.leasing_offers import (
    copy_request,
    create_offer,
    leasing_journey,
    record_rejection,
    unanswered_offer,
)
from app.services.leasing_runs import claim_run, finish_run, saved_event
from app.services.live_workflow_support import (
    LeasingDecision,
    NoArguments,
    OfferRequest,
    save_live_trace,
    validate_live_offer,
)


async def execute_live_leasing(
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
        live=True,
    )
    if not is_new:
        saved = saved_event(store, scope, event_id, clock=clock)
        return saved, 202 if saved["run_status"] == "RUNNING" else 200
    evidence, usage, events, error, decision = [], {}, [], None, None
    created = {}

    def read_context():
        with store.session(remaining_seconds=budget.remaining()) as session:
            context = retrieve_leasing_context(session, scope, journey_id, at=clock())
            offer = unanswered_offer(session, scope, journey_id) if operation is None else None
            declined = offer and offer.apartment_id
        # A concern counts as a no to their last offer, so its apartment is no alternative.
        found = context["alternatives"]
        left = [item for item in found["items"] if item["apartment"]["id"] != declined]
        found.update(items=left, total=found["total"] - len(found["items"]) + len(left))
        return context

    def context_read(_args):
        context = read_context()
        return {
            "journey_id": journey_id,
            "prospect_id": prospect_id,
            "requested_apartment_id": operation["apartment_id"] if operation else None,
            "prospect": {
                key: next(
                    node["fields"] for node in context["nodes"] if node["kind"] == "Prospect"
                )[key]
                for key in ("budget_cents", "required_bedrooms", "pets_required")
            },
            "history": [
                (node["fields"].get("message_excerpt") or "")[:100]
                for node in context["nodes"]
                if node["kind"] == "Interaction"
            ][-1:],
            "retrieved_at": context["retrieved_at"],
            "eligible_alternatives": [
                {
                    key: item["apartment"][key]
                    for key in (
                        "id",
                        "unit_label",
                        "monthly_rent_cents",
                        "bedrooms",
                        "pets_allowed",
                    )
                }
                for item in context["alternatives"]["items"][:3]
            ],
            "eligible_total": context["alternatives"]["total"],
            "note": (
                "Context and eligible inventory are prefetched. Request a validated offer "
                "directly when justified; extra read tools are optional."
            ),
        }

    def alternatives(_args):
        return read_context()["alternatives"]

    def request_offer(args):
        budget.remaining()
        if claimed["confirmation"] and operation is None:
            raise DomainError(
                "CONFIRMATION_REQUIRED", "Acceptance requires the explicit offer response controls."
            )
        with store.session(write=True, remaining_seconds=budget.remaining()) as session:
            run = scope.get(session, AgentRun, initial["run_id"])
            item = scope.get(session, Interaction, initial["interaction_id"])
            journey = leasing_journey(session, scope, journey_id)
            if run.status != "RUNNING" or clock() >= run.deadline_at:
                raise DomainError("RUN_TIMEOUT", "Run ended before the offer action.")
            existing = session.scalar(
                select(LeasingOffer).where(LeasingOffer.source_interaction_id == item.id)
            )
            if existing:
                if existing.apartment_id != str(args.apartment_id):
                    raise DomainError(
                        "IDEMPOTENCY_CONFLICT", "This event already created another offer."
                    )
                return created["facts"]
            if journey.version != claimed["version"]:
                raise DomainError("STALE_VERSION", "Journey changed during model execution.")
            if operation and str(args.apartment_id) != operation["apartment_id"]:
                raise DomainError("INVALID_SELECTION", "Explicit operator selection cannot change.")
            context = retrieve_leasing_context(session, scope, journey_id, at=clock())
            candidate = next(
                (
                    x
                    for x in context["alternatives"]["items"]
                    if x["apartment"]["id"] == str(args.apartment_id)
                ),
                None,
            )
            if candidate is None:
                raise DomainError(
                    "INELIGIBLE_APARTMENT", "Selection must satisfy saved requirements."
                )
            prospect = scope.get(session, Prospect, prospect_id)
            apartment = scope.get(session, Apartment, str(args.apartment_id))
            request = copy_request(prospect, apartment)
            # When the team chooses an apartment itself, the customer has said nothing new.
            if operation is None:
                record_rejection(session, scope, journey, item, clock())
            offer = create_offer(
                session,
                scope,
                item,
                run,
                request=request,
                expected_version=journey.version,
                apartment_version=apartment.version,
                prospect_version=prospect.version,
                rationale=candidate["rationale"],
                message=grounded_offer_message(request),
                at=clock(),
            )
            for audit in session.scalars(
                select(AuditEvent).where(AuditEvent.interaction_id == item.id)
            ):
                audit.run_id = run.id
            facts = {
                **request.model_dump(mode="json"),
                "offer_id": offer.id,
                "canonical_reply": offer.message,
            }
            created.update(id=offer.id, request=request, facts=facts)
            return facts

    tools = [
        LiveTool(
            "get_customer_context",
            "Read the accepted prospect's saved context.",
            NoArguments,
            context_read,
        ),
        LiveTool(
            "find_available_apartments",
            "Return Python-validated eligible inventory only.",
            NoArguments,
            alternatives,
        ),
        LiveTool(
            "request_validated_offer",
            "Request one eligible offer for an objection. Never accepts or recovers.",
            OfferRequest,
            request_offer,
            mutating=True,
        ),
    ]
    try:
        budget.tool()
        context = context_read(NoArguments())
        evidence.append({"context": context})
        with store.session(write=True, remaining_seconds=budget.remaining()) as session:
            run = scope.get(session, AgentRun, initial["run_id"])
            run.evidence_json, run.limits_json = evidence, budget.snapshot()
        result = await adapter.execute(
            workflow="LEASING",
            message=message,
            context=context,
            budget=budget,
            tools=tools,
            result_schema=LeasingDecision,
            run_id=initial["run_id"],
        )
        decision = LeasingDecision.model_validate(result.payload)
        evidence.append(
            {
                "unverified_model_output": decision.model_dump(mode="json"),
                "customer_reply_source": "POLICY_FACTS",
            }
        )
        usage, events = result.usage, result.tool_events
        if created:
            reply = validate_live_offer(decision, created["request"])
            with store.session(write=True, remaining_seconds=budget.remaining()) as session:
                run = scope.get(session, AgentRun, initial["run_id"])
                if run.status != "RUNNING" or clock() >= run.deadline_at:
                    raise DomainError("RUN_TIMEOUT", "Offer reply arrived after the run deadline.")
                offer = scope.get(session, LeasingOffer, created["id"])
                offer.message = reply
        else:
            reply = "No offer was created. Review the saved requirements and alternatives."
    except SQLAlchemyError:
        raise
    except Exception as failure:
        error = getattr(failure, "code", "MODEL_UNAVAILABLE")
        usage, events = getattr(failure, "usage", usage), getattr(failure, "tool_events", events)
        reply = (
            grounded_offer_message(created["request"])
            if created
            else "AI execution could not finish. No offer was created."
        )
    save_live_trace(store, scope, initial, events, clock=clock)
    outcome = "OFFER_CREATED" if created else "NEEDS_REVIEW"
    if error == "CONFIRMATION_REQUIRED":
        outcome, reply = (
            "CONFIRMATION_REQUIRED",
            "Use the explicit offer response controls to accept. "
            "No new offer or recovery was recorded.",
        )
    if decision and not created and (decision.intent == "confirmation" or claimed["confirmation"]):
        outcome, reply = (
            "CONFIRMATION_REQUIRED",
            "Use the explicit offer response controls to accept. No recovery was recorded.",
        )
    # Whether a clear no counts is not for the model to decide.
    turned_down = decision and (
        claimed["clear_no"] or decision.intent in {"pricing", "bedroom", "location", "preference"}
    )
    try:
        if turned_down and not created and not claimed["confirmation"] and not error:
            budget.tool(mutating=True)
            with store.session(write=True, remaining_seconds=budget.remaining()) as session:
                item = scope.get(session, Interaction, initial["interaction_id"])
                journey = leasing_journey(session, scope, journey_id)
                run = scope.get(session, AgentRun, initial["run_id"])
                if (
                    journey.version == claimed["version"]
                    and run.status == "RUNNING"
                    and clock() < run.deadline_at
                ):
                    record_rejection(session, scope, journey, item, clock())
                    append_audit(
                        session,
                        scope,
                        journey,
                        item,
                        kind="INTENT_EXTRACTED",
                        at=clock(),
                        run_id=run.id,
                        result_json={"intent": decision.intent},
                    )
            budget.tool()
            if not alternatives(NoArguments())["items"]:
                outcome, reply = "NO_ELIGIBLE_ALTERNATIVE", NO_MATCH_REPLY
    except DomainError as failure:
        error, outcome = failure.code, "NEEDS_REVIEW"
        reply = "Execution could not finish. Review saved effects before another event."
    return finish_run(
        store,
        scope,
        initial,
        outcome=outcome,
        reply=reply,
        clock=clock,
        budget=budget,
        evidence=evidence,
        error=error,
        offer_id=created.get("id"),
        failed=bool(error),
        usage={"mode": "LIVE", "model": adapter.model, **usage},
        summary={"intent": decision.intent, "ai_summary_unverified": decision.decision_summary}
        if decision
        else {},
    ), 201
