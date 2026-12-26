import asyncio
from datetime import timedelta

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.agent.leasing_bounds import LeasingBudget as ExecutionBudget
from app.agent.maintenance_copy import (
    MaintenanceCopyRequest,
    MaintenanceCopyResponse,
    maintenance_reply,
)
from app.agent.maintenance_tools import dispatch_maintenance_tool
from app.context.maintenance import retrieve_maintenance_context
from app.models import (
    AgentRun,
    Apartment,
    AuditEvent,
    Interaction,
    Journey,
    MaintenanceRequest,
    Resident,
)
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from app.services.journeys import append_audit
from app.services.maintenance_results import maintenance_result
from app.services.maintenance_triage import POLICY_VERSION, classify_maintenance


async def execute_maintenance(store, scope, body, *, adapter, clock):
    budget, received = ExecutionBudget(), clock()
    triage = classify_maintenance(body.message)
    try:
        with store.session(write=True, remaining_seconds=budget.remaining()) as session:
            resident = scope.get(session, Resident, str(body.customer.id))
            scope.get(session, Apartment, resident.apartment_id)
            if body.apartment_id and str(body.apartment_id) != resident.apartment_id:
                raise DomainError(
                    "SUBJECT_MISMATCH", "Resident does not belong to this apartment.", 403
                )
            item, new = record_interaction(
                session,
                scope,
                event_id=body.event_id,
                customer_kind="RESIDENT",
                customer_id=resident.id,
                journey_id=None,
                message=body.message,
                received_at=received,
                operation_payload={
                    "apartment_id": str(body.apartment_id) if body.apartment_id else None
                },
            )
            if not new:
                result = item.saved_result_json
                return result, 202 if result["run_status"] == "RUNNING" else 200
            at = clock()
            found = dispatch_maintenance_tool(
                session,
                scope,
                item,
                triage,
                budget,
                "find_existing_work_orders",
                {"resident_id": resident.id},
                at=at,
            )
            order = dispatch_maintenance_tool(
                session,
                scope,
                item,
                triage,
                budget,
                "create_work_order",
                {"interaction_id": item.id},
                at=at,
            )
            request = session.scalar(
                select(MaintenanceRequest).where(MaintenanceRequest.interaction_id == item.id)
            )
            journey = scope.get(session, Journey, item.journey_id)
            run = AgentRun(
                **scope.values(journey.property_id),
                interaction_id=item.id,
                status="RUNNING",
                started_at=received,
                deadline_at=received + timedelta(seconds=60),
                policy_version=POLICY_VERSION,
            )
            session.add(run)
            session.flush()
            traces = [
                ("find_existing_work_orders", {"work_order_id": found.id if found else None}),
                (
                    "create_work_order",
                    {"work_order_id": order.id if order else None, "outcome": request.outcome},
                ),
            ]
            if order and triage["urgency"] == "URGENT":
                escalated = dispatch_maintenance_tool(
                    session,
                    scope,
                    item,
                    triage,
                    budget,
                    "escalate_work_order",
                    {"work_order_id": order.id},
                    at=clock(),
                )
                traces.append(
                    ("escalate_work_order", {"work_order_id": order.id, "changed": escalated})
                )
            for name, result in traces:
                append_audit(
                    session,
                    scope,
                    journey,
                    item,
                    kind="TOOL_EXECUTED",
                    at=clock(),
                    run_id=run.id,
                    tool_name=name,
                    actor_kind="POLICY",
                    result_json=result,
                )
            for audit in session.scalars(
                select(AuditEvent).where(AuditEvent.interaction_id == item.id)
            ):
                audit.run_id = run.id
            run.limits_json = budget.snapshot()
            payload = MaintenanceCopyRequest(
                work_order_id=order.id if order else None,
                outcome=request.outcome,
                state=journey.state,
                severity=triage["severity"],
                escalated=bool(order and order.escalated_at),
                safety_guidance=triage["safety_guidance"],
            )
            initial = maintenance_result(
                item,
                journey.id,
                order.id if order else None,
                request_id=request.id,
                run_id=run.id,
                triage=triage,
                outcome=request.outcome,
                reply=maintenance_reply(payload),
                status="RUNNING",
            )
            initial["processing_status"] = "PROCESSING"
            item.processing_status, item.saved_result_json = "PROCESSING", initial
            resident_id = resident.id
    except SQLAlchemyError:
        if triage["urgency"] == "URGENT":
            raise DomainError(
                "SAFETY_ACTION_FAILED",
                "Urgent safety records could not be saved. "
                "Contact local emergency services for immediate danger; "
                "no escalation is confirmed.",
                503,
            ) from None
        raise
    evidence, error, live_result = [], None, None
    try:
        budget.tool()
        with store.session(remaining_seconds=budget.remaining()) as session:
            context = retrieve_maintenance_context(
                session, scope, resident_id, journey_id=initial["journey_id"], at=clock()
            )
        evidence = [{"context": context}, {"model_request": payload.model_dump(mode="json")}]
        if getattr(adapter, "is_live", False):
            from app.services.live_workflow_maintenance import generate_live_maintenance

            try:
                live_result = await generate_live_maintenance(
                    store,
                    scope,
                    initial,
                    adapter=adapter,
                    budget=budget,
                    body=body,
                    context=context,
                    clock=clock,
                )
                evidence.append(live_result["evidence"])
            except SQLAlchemyError:
                raise
            except Exception as failure:
                error = getattr(failure, "code", "MODEL_UNAVAILABLE")
                live_result = {
                    "usage": {
                        "mode": "LIVE",
                        "model": adapter.model,
                        **getattr(failure, "usage", {}),
                    }
                }
                from app.services.live_workflow_support import save_live_trace

                save_live_trace(
                    store, scope, initial, getattr(failure, "tool_events", []), clock=clock
                )
        else:
            timeout = budget.reserve_model(payload.model_dump(mode="json"))
            with store.session(write=True, remaining_seconds=budget.remaining()) as session:
                run = scope.get(session, AgentRun, initial["run_id"])
                run.evidence_json, run.limits_json = evidence, budget.snapshot()
                item = scope.get(session, Interaction, initial["interaction_id"])
                append_audit(
                    session,
                    scope,
                    scope.get(session, Journey, item.journey_id),
                    item,
                    kind="CONTEXT_RETRIEVED",
                    at=clock(),
                    run_id=run.id,
                    result_json={"truncated": context["truncated"]},
                )
            try:
                draft = await asyncio.wait_for(adapter.maintenance_reply(payload), timeout=timeout)
                draft = MaintenanceCopyResponse.model_validate(draft)
                if (
                    draft.reply_text != maintenance_reply(payload)
                    or len(draft.model_dump_json().encode()) > 1000
                ):
                    raise ValueError("Ungrounded mock reply.")
            except (ValidationError, ValueError, TypeError):
                error = "MODEL_INVALID"
            except TimeoutError:
                error = "MODEL_TIMEOUT"
            except Exception:
                error = "MODEL_UNAVAILABLE"
        budget.remaining()
    except DomainError as failure:
        error = failure.code
    with store.session(write=True) as session:
        item = scope.get(session, Interaction, initial["interaction_id"])
        run = scope.get(session, AgentRun, initial["run_id"])
        if run.status != "RUNNING":
            return item.saved_result_json, 201
        at = clock()
        if at >= run.deadline_at:
            error = "RUN_TIMEOUT"
        status = (
            "TIMED_OUT"
            if error in {"RUN_TIMEOUT", "MODEL_TIMEOUT"}
            else "PARTIAL"
            if error
            else "SUCCEEDED"
        )
        effects = session.scalars(
            select(AuditEvent.id).where(AuditEvent.interaction_id == item.id)
        ).all()
        result = {
            **initial,
            "processing_status": "COMPLETED",
            "reply": live_result.get("reply", initial["reply"])
            if live_result
            else initial["reply"],
            "run_status": status,
            "error": error,
            "needs_review": error is not None or initial["work_order_id"] is None,
            "partial_effects": error is not None,
            "committed_effect_ids": effects,
        }
        run.status, run.ended_at, run.error_code = status, at, error
        run.needs_review, run.partial_effects = result["needs_review"], result["partial_effects"]
        run.reply_text, run.limits_json = result["reply"], budget.snapshot()
        run.evidence_json, run.decision_summary_json = (
            evidence,
            {
                "outcome": initial["outcome"],
                "error": error,
                **(
                    {"ai_extraction": live_result["decision"]}
                    if live_result and "decision" in live_result
                    else {}
                ),
            },
        )
        run.usage_json = (
            live_result["usage"]
            if live_result
            else {
                "mode": "MOCK",
                "actual_usage": None,
                "reserved_tokens": budget.reserved_tokens,
            }
        )
        run.latency_ms = max(0, int((at - run.started_at).total_seconds() * 1000))
        item.processing_status, item.saved_result_json = "COMPLETED", result
        append_audit(
            session,
            scope,
            scope.get(session, Journey, item.journey_id),
            item,
            kind="MAINTENANCE_RUN_FINISHED",
            at=at,
            run_id=run.id,
            result_json={
                "status": status,
                "error": error,
                "reply_source": "FALLBACK" if error else "LIVE" if live_result else "MOCK",
            },
        )
        return result, 201
