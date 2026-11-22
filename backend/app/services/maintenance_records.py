from datetime import datetime

from sqlalchemy.orm import Session

from app.models import Journey, MaintenanceRequest, WorkOrder
from app.repositories.scope import Scope
from app.services.errors import DomainError
from app.services.journeys import append_audit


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
    journey = scope.get(session, Journey, order.journey_id)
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
