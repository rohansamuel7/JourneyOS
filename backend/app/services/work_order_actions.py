from app.models import Journey, MaintenanceRequest, Resident, WorkOrder
from app.services.errors import DomainError
from app.services.journeys import append_audit, transition_journey


def work_case(session, scope, order_id):
    order = scope.get(session, WorkOrder, order_id)
    journey = scope.get(session, Journey, order.journey_id)
    if journey.workflow != "MAINTENANCE":
        raise DomainError("WORKFLOW_MISMATCH", "Work order requires a maintenance journey.")
    return order, journey


def check_versions(order, journey, body):
    if (
        order.version != body.expected_work_order_version
        or journey.version != body.expected_journey_version
    ):
        raise DomainError("STALE_VERSION", "Case changed; refresh before recording another action.")


def create_reviewed_order(session, scope, request_id, interaction, *, expected_version, reason, at):
    request = scope.get(session, MaintenanceRequest, request_id)
    journey = scope.get(session, Journey, request.journey_id)
    if request.work_order_id:
        return scope.get(session, WorkOrder, request.work_order_id), "WORK_ORDER_REUSED"
    if journey.state != "TRIAGED" or journey.version != expected_version:
        raise DomainError("STALE_VERSION", "Refresh the review case before creating an order.")
    resident = scope.get(session, Resident, request.resident_id)
    if resident.apartment_id != request.apartment_id:
        raise DomainError("SUBJECT_MISMATCH", "Resident no longer belongs to this apartment.")
    order = WorkOrder(
        **scope.values(request.property_id),
        journey_id=journey.id,
        original_request_id=request.id,
        apartment_id=request.apartment_id,
        incident_key="request:" + request.id,
        category=request.category,
        location=request.location,
        status="OPEN",
        priority="NORMAL",
        created_at=at,
        details_json={"review_reason": reason, "severity": "NORMAL"},
    )
    session.add(order)
    session.flush()
    request.work_order_id, request.outcome = order.id, "NEW_ORDER"
    transition_journey(
        session,
        scope,
        journey.id,
        "WORK_ORDER_CREATED",
        interaction,
        expected_version=expected_version,
        at=at,
    )
    append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="REVIEWED_ORDER_CREATED",
        at=at,
        actor_kind="OPERATOR",
        result_json={"work_order_id": order.id, "reason": reason},
    )
    return order, "NEW_ORDER"
