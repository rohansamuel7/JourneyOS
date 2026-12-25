from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Journey, MaintenanceRequest, WorkOrder
from app.repositories.scope import Scope
from app.services.errors import DomainError
from app.services.journeys import append_audit


def find_existing_order(session, scope, resident, category, location, triage=None):
    if category == "OTHER" or location in {"OTHER", "UNKNOWN"}:
        return None
    if triage and (
        triage["separate_incident"] or (not triage["confident"] and not triage["same_issue"])
    ):
        return None
    query = select(WorkOrder).where(
        *scope.filters(WorkOrder),
        WorkOrder.apartment_id == resident.apartment_id,
        WorkOrder.category == category,
        WorkOrder.location == location,
        WorkOrder.status.in_(("OPEN", "IN_PROGRESS")),
    )
    if triage:
        key = category + ":" + location + ":" + triage["asset"]
        exact = session.scalar(query.where(WorkOrder.incident_key == key))
        if exact is not None:
            return exact
        # Old M2 reports lack fixture detail. Reuse them only on an explicit same-case report.
        if triage["same_issue"]:
            return session.scalar(query.where(WorkOrder.incident_key == category + ":" + location))
        return None
    return session.scalar(query.where(WorkOrder.incident_key == category + ":" + location))


def set_reviewed(order, journey, at):
    """Record that someone looked at open work, or take it back. The repair stays as it is."""
    if order.status not in {"OPEN", "IN_PROGRESS"}:
        raise DomainError("INVALID_TRANSITION", "Only open work can be reviewed.")
    order.details_json = {**(order.details_json or {}), "reviewed_at": at and at.isoformat()}
    order.version += 1
    journey.version += 1
    return "REVIEWED" if at else "REVIEW_UNDONE"


def escalate_order(session, scope, order_id, interaction, *, reason, severity, at):
    order = scope.get(session, WorkOrder, order_id)
    journey = scope.get(session, Journey, order.journey_id)
    if interaction.journey_id != journey.id or order.status not in {"OPEN", "IN_PROGRESS"}:
        raise DomainError("INVALID_TRANSITION", "Only the associated open case can be escalated.")
    if order.escalated_at is not None:
        details = order.details_json or {}
        ranks = {"LOW": 0, "NORMAL": 1, "HIGH": 2, "EMERGENCY": 3}
        if ranks.get(severity, 0) > ranks.get(details.get("severity"), 0):
            order.details_json = {
                **details,
                "severity": severity,
                "escalation_reason": reason,
                "reviewed_at": None,
            }
            order.version += 1
            journey.version += 1
            append_audit(
                session,
                scope,
                journey,
                interaction,
                kind="SAFETY_SEVERITY_RAISED",
                at=at,
                effect_key=f"{order.id}:severity:{severity}",
                result_json={"reason": reason, "severity": severity, "work_order_id": order.id},
            )
        return False
    if journey.state == "WORK_ORDER_CREATED":
        from app.services.journeys import transition_journey

        transition_journey(
            session,
            scope,
            journey.id,
            "ESCALATED",
            interaction,
            expected_version=journey.version,
            at=at,
        )
    elif journey.state == "IN_PROGRESS":
        order.priority, order.escalated_at = "URGENT", at
        order.version += 1
        journey.version += 1
    else:
        raise DomainError("INVALID_TRANSITION", "This case cannot be escalated.")
    order.details_json = {
        **(order.details_json or {}),
        "escalation_reason": reason,
        "severity": severity,
        "reviewed_at": None,
    }
    append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="WORK_ORDER_ESCALATED",
        at=at,
        effect_key=f"{order.id}:escalated",
        result_json={
            "work_order_id": order.id,
            "reason": reason,
            "severity": severity,
            "delivery": "INTERNAL_ONLY",
        },
    )
    return True


def link_duplicate(
    session: Session, scope: Scope, request_id: str, work_order_id: str, *, at: datetime
) -> MaintenanceRequest:
    request = scope.get(session, MaintenanceRequest, request_id)
    order = scope.get(session, WorkOrder, work_order_id)
    if request.work_order_id:
        if request.work_order_id != order.id:
            raise DomainError("ALREADY_LINKED", "Report is already associated with another order.")
        return request
    if (
        order.status not in {"OPEN", "IN_PROGRESS"}
        or (request.apartment_id, request.category, request.location)
        != (order.apartment_id, order.category, order.location)
        or request.category == "OTHER"
        or request.location in {"OTHER", "UNKNOWN"}
        or request.journey_id != order.journey_id
        or request.id == order.original_request_id
    ):
        raise DomainError(
            "INVALID_DUPLICATE", "Report is not an exact match to the existing open case."
        )
    if at < order.created_at or at < request.interaction.received_at:
        raise DomainError("INVALID_TIMESTAMP", "Duplicate linkage cannot precede its records.")
    request.work_order_id = order.id
    request.outcome, request.duplicate_prevented_at = "DUPLICATE_PREVENTED", at
    # A new report is news: someone has to look again, and a step from before it is out of date.
    order.details_json = {**(order.details_json or {}), "reviewed_at": None}
    journey = scope.get(session, Journey, order.journey_id)
    order.version += 1
    journey.version += 1
    append_audit(
        session,
        scope,
        journey,
        request.interaction,
        kind="DUPLICATE_PREVENTED",
        at=at,
        effect_key=f"{request.interaction_id}:duplicate:{order.id}",
        result_json={"work_order_id": order.id, "request_id": request.id},
    )
    return request
