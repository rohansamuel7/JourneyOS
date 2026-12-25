from sqlalchemy import select

from app.models import Interaction, Journey, MaintenanceRequest, Resident
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from app.services.journeys import append_audit, transition_journey
from app.services.maintenance_records import escalate_order, set_reviewed
from app.services.maintenance_results import maintenance_result
from app.services.work_order_actions import check_versions, create_reviewed_order, work_case


def execute_work_command(store, scope, order_id, body, *, clock):
    received = clock()
    with store.session(write=True) as session:
        order, journey = work_case(session, scope, order_id)
        at = clock()
        item, new = record_interaction(
            session,
            scope,
            event_id=body.event_id,
            customer_kind="RESIDENT",
            customer_id=journey.resident_id,
            journey_id=journey.id,
            event_type=body.command.type,
            received_at=received,
            operation_payload=body.model_dump(mode="json"),
        )
        if not new:
            if item.saved_result_json.get("run_status") == "FAILED":
                raise DomainError(item.saved_result_json["error"], item.saved_result_json["reply"])
            return item.saved_result_json, 200
        check_versions(order, journey, body)
        action = body.command.type
        if action == "ESCALATE_WORK":
            changed = escalate_order(
                session, scope, order.id, item, reason=body.command.details, severity="HIGH", at=at
            )
            outcome = "ESCALATED" if changed else "ALREADY_ESCALATED"
        elif action in {"REVIEW_WORK", "UNREVIEW_WORK"}:
            outcome = set_reviewed(order, journey, at if action == "REVIEW_WORK" else None)
        else:
            target = {
                "START_WORK": "IN_PROGRESS",
                "RESOLVE_WORK": "RESOLVED",
                "CLOSE_WORK": "CLOSED",
            }[action]
            audit = transition_journey(
                session,
                scope,
                journey.id,
                target,
                item,
                expected_version=body.expected_journey_version,
                at=at,
            )
            audit.actor_kind = "OPERATOR"
            if action == "RESOLVE_WORK":
                order.details_json = {
                    **(order.details_json or {}),
                    "resolution_details": body.command.details,
                }
            outcome = target
        audit = append_audit(
            session,
            scope,
            journey,
            item,
            kind=action,
            at=at,
            actor_kind="OPERATOR",
            effect_key=f"{item.id}:{action}:{order.id}",
            result_json={
                "work_order_id": order.id,
                "outcome": outcome,
                "details": body.command.details,
            },
        )
        result = maintenance_result(
            item,
            journey.id,
            order.id,
            outcome=outcome,
            reply="Operator action recorded. No external dispatch was performed.",
            effects=[audit.id],
        )
        item.saved_result_json = result
        return result, 201


def record_feedback(store, scope, order_id, body, *, clock):
    with store.session(write=True) as session:
        order, journey = work_case(session, scope, order_id)
        resident = scope.get(session, Resident, str(body.resident_id))
        if resident.apartment_id != order.apartment_id:
            raise DomainError(
                "SUBJECT_MISMATCH", "Resident feedback belongs to another apartment.", 403
            )
        at = clock()
        item, new = record_interaction(
            session,
            scope,
            event_id=body.event_id,
            customer_kind="RESIDENT",
            customer_id=resident.id,
            journey_id=journey.id,
            event_type="RESIDENT_FEEDBACK",
            message=body.comment,
            received_at=at,
            operation_payload=body.model_dump(mode="json"),
        )
        if not new:
            return item.saved_result_json, 200
        check_versions(order, journey, body)
        if order.status not in {"RESOLVED", "CLOSED"}:
            raise DomainError(
                "INVALID_TRANSITION", "Record a resolution before post-repair feedback."
            )
        order.version += 1
        journey.version += 1
        audit = append_audit(
            session,
            scope,
            journey,
            item,
            kind="RESIDENT_FEEDBACK",
            at=at,
            actor_kind="OPERATOR",
            effect_key=f"{item.id}:feedback:{order.id}",
            result_json={
                "resident_id": resident.id,
                "comment": body.comment,
                "rating": body.rating,
                "occurred_at": at.isoformat(),
            },
        )
        result = maintenance_result(
            item,
            journey.id,
            order.id,
            outcome="FEEDBACK_RECORDED",
            reply="Resident feedback recorded. Journey state is unchanged.",
            effects=[audit.id],
        )
        item.saved_result_json = result
        return result, 201


def ensure_work_order(store, scope, request_id, body, *, clock):
    with store.session(write=True) as session:
        request = scope.get(session, MaintenanceRequest, request_id)
        journey = scope.get(session, Journey, request.journey_id)
        at = clock()
        item, new = record_interaction(
            session,
            scope,
            event_id=body.event_id,
            customer_kind="RESIDENT",
            customer_id=request.resident_id,
            journey_id=journey.id,
            event_type="CREATE_WORK_ORDER",
            received_at=at,
            operation_payload={**body.model_dump(mode="json"), "request_id": request.id},
        )
        if not new:
            return item.saved_result_json, 200
        order, outcome = create_reviewed_order(
            session,
            scope,
            request.id,
            item,
            expected_version=body.expected_journey_version,
            reason=body.reason,
            at=at,
        )
        audit = append_audit(
            session,
            scope,
            journey,
            item,
            kind="WORK_ORDER_ASSOCIATED",
            at=at,
            actor_kind="OPERATOR",
            result_json={"work_order_id": order.id, "request_id": request.id},
        )
        result = maintenance_result(
            item,
            journey.id,
            order.id,
            request_id=request.id,
            triage=request.triage_json,
            outcome=outcome,
            reply="Work order association recorded.",
            effects=[audit.id],
        )
        item.saved_result_json = result
        return result, 201


def record_work_denial(store, scope, order_id, body, code, *, clock):
    with store.session(write=True) as session:
        order, journey = work_case(session, scope, order_id)
        if session.scalar(
            select(Interaction.id).where(
                Interaction.event_id == body.event_id, *scope.filters(Interaction)
            )
        ):
            return
        item, _ = record_interaction(
            session,
            scope,
            event_id=body.event_id,
            customer_kind="RESIDENT",
            customer_id=journey.resident_id,
            journey_id=journey.id,
            event_type=body.command.type,
            received_at=clock(),
            operation_payload=body.model_dump(mode="json"),
        )
        audit = append_audit(
            session,
            scope,
            journey,
            item,
            kind="COMMAND_REJECTED",
            at=clock(),
            actor_kind="OPERATOR",
            result_json={"code": code, "work_order_id": order.id},
        )
        item.saved_result_json = maintenance_result(
            item,
            journey.id,
            order.id,
            outcome="COMMAND_REJECTED",
            reply="Response rejected. Review saved case before a new event.",
            status="FAILED",
            error=code,
            effects=[audit.id],
        )
