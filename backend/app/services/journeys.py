from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models import AuditEvent, Interaction, Journey, LeasingOffer, Prospect, Resident, WorkOrder
from app.models.base import utcnow
from app.repositories.scope import Scope
from app.services.errors import DomainError

TRANSITIONS = {
    "NEW": {"ACTIVE", "LOST"},
    "ACTIVE": {"AT_RISK", "LOST"},
    "AT_RISK": {"ALTERNATIVE_OFFERED", "LOST"},
    "ALTERNATIVE_OFFERED": {"RECOVERED", "AT_RISK", "LOST"},
    "REPORTED": {"TRIAGED"},
    "TRIAGED": {"WORK_ORDER_CREATED"},
    "WORK_ORDER_CREATED": {"ESCALATED", "IN_PROGRESS"},
    "ESCALATED": {"IN_PROGRESS"},
    "IN_PROGRESS": {"RESOLVED"},
    "RESOLVED": {"CLOSED"},
}


def append_audit(
    session: Session,
    scope: Scope,
    journey: Journey,
    interaction: Interaction,
    *,
    kind: str,
    at: datetime,
    effect_key: str | None = None,
    **values,
) -> AuditEvent:
    sequence = (
        session.scalar(
            select(func.max(AuditEvent.sequence)).where(AuditEvent.journey_id == journey.id)
        )
        or 0
    ) + 1
    audit = AuditEvent(
        **scope.values(journey.property_id),
        journey_id=journey.id,
        interaction_id=interaction.id,
        sequence=sequence,
        kind=kind,
        occurred_at=at,
        effect_key=effect_key,
        **values,
    )
    session.add(audit)
    session.flush()
    return audit


def create_journey(
    session: Session,
    scope: Scope,
    interaction: Interaction,
    workflow: str,
    *,
    identifier: str | None = None,
) -> Journey:
    scope.require_property(interaction.property_id)
    if interaction.dataset_id != scope.dataset_id or interaction.dataset_kind != scope.dataset_kind:
        raise DomainError("SCOPE_DENIED", "Interaction belongs to another dataset.", 403)
    if interaction.journey_id:
        raise DomainError("ALREADY_LINKED", "Interaction already belongs to a journey.")
    if workflow == "LEASING" and interaction.prospect_id:
        scope.get(session, Prospect, interaction.prospect_id)
        subject = {"prospect_id": interaction.prospect_id}
        state = "NEW"
    elif workflow == "MAINTENANCE" and interaction.resident_id:
        resident = scope.get(session, Resident, interaction.resident_id)
        subject = {
            "resident_id": resident.id,
            "apartment_id": resident.apartment_id,
            "first_reported_at": interaction.received_at,
        }
        state = "REPORTED"
    else:
        raise DomainError("SUBJECT_MISMATCH", "Workflow requires its corresponding customer.")
    journey = Journey(
        **scope.values(interaction.property_id),
        workflow=workflow,
        state=state,
        created_at=interaction.received_at,
        **subject,
    )
    if identifier:
        journey.id = identifier
    session.add(journey)
    session.flush()
    interaction.journey_id = journey.id
    append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="STATE_TRANSITION",
        at=interaction.received_at,
        from_state=None,
        to_state=state,
        effect_key=f"{interaction.id}:created:{journey.id}",
    )
    return journey


def transition_journey(
    session: Session,
    scope: Scope,
    journey_id: str,
    target: str,
    interaction: Interaction,
    *,
    expected_version: int,
    at: datetime | None = None,
) -> AuditEvent:
    journey = scope.get(session, Journey, journey_id)
    if interaction.journey_id != journey.id or interaction.property_id != journey.property_id:
        raise DomainError("SUBJECT_MISMATCH", "Transition event belongs to another journey.")
    key = f"{interaction.id}:transition:{target}:{journey.id}"
    existing = session.scalar(select(AuditEvent).where(AuditEvent.effect_key == key))
    if existing:
        return existing
    if target not in TRANSITIONS.get(journey.state, set()):
        raise DomainError("INVALID_TRANSITION", "Requested journey transition is not allowed.")
    at = at or utcnow()
    last_at = session.scalar(
        select(func.max(AuditEvent.occurred_at)).where(AuditEvent.journey_id == journey.id)
    )
    if at < interaction.received_at or (last_at and at < last_at):
        raise DomainError("INVALID_TIMESTAMP", "Transitions cannot precede their evidence.")
    if target == "RECOVERED":
        accepted = session.scalar(
            select(LeasingOffer.id).where(
                LeasingOffer.journey_id == journey.id,
                LeasingOffer.status == "ACCEPTED",
                LeasingOffer.accepted_at == at,
                LeasingOffer.expires_at > at,
                LeasingOffer.created_at <= at,
            )
        )
        if interaction.event_type != "ACCEPT_OFFER" or accepted is None:
            raise DomainError(
                "ACCEPTANCE_REQUIRED", "Recovery requires a recorded explicit acceptance."
            )
    if target == "ALTERNATIVE_OFFERED" and not session.scalar(
        select(LeasingOffer.id).where(
            LeasingOffer.journey_id == journey.id,
            LeasingOffer.status == "OFFERED",
            LeasingOffer.created_at <= at,
            LeasingOffer.expires_at > at,
        )
    ):
        raise DomainError("OFFER_REQUIRED", "An offered state requires a current persisted offer.")
    required_event = {
        "LOST": "END_SEARCH",
        "IN_PROGRESS": "START_WORK",
        "RESOLVED": "RESOLVE_WORK",
        "CLOSED": "CLOSE_WORK",
    }.get(target)
    if required_event and interaction.event_type != required_event:
        raise DomainError(
            "OPERATOR_EVENT_REQUIRED", "This state requires an explicit lifecycle event."
        )
    order = None
    if target in {"WORK_ORDER_CREATED", "ESCALATED", "IN_PROGRESS", "RESOLVED", "CLOSED"}:
        order = session.scalar(select(WorkOrder).where(WorkOrder.journey_id == journey.id))
        if order is None:
            raise DomainError(
                "WORK_ORDER_REQUIRED", "This transition requires a canonical work order."
            )
    previous = journey.state
    values = {"state": target, "version": expected_version + 1}
    field = {
        "AT_RISK": "first_at_risk_at",
        "RECOVERED": "recovered_at",
        "RESOLVED": "resolved_at",
        "CLOSED": "closed_at",
    }.get(target)
    if field and getattr(journey, field) is None:
        values[field] = at
    changed = session.execute(
        update(Journey)
        .where(
            Journey.id == journey.id, Journey.version == expected_version, *scope.filters(Journey)
        )
        .values(**values)
    )
    if changed.rowcount != 1:
        raise DomainError("STALE_VERSION", "Journey was changed by another operation.")
    session.refresh(journey)
    if order is not None:
        if target == "ESCALATED":
            order.priority, order.escalated_at = "URGENT", order.escalated_at or at
        elif target in {"IN_PROGRESS", "RESOLVED", "CLOSED"}:
            order.status = target
            order_field = {
                "IN_PROGRESS": "started_at",
                "RESOLVED": "resolved_at",
                "CLOSED": "closed_at",
            }[target]
            setattr(order, order_field, getattr(order, order_field) or at)
        order.version += 1
    return append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="STATE_TRANSITION",
        at=at,
        effect_key=key,
        from_state=previous,
        to_state=target,
        result_json={"state": target},
    )
