import hashlib
import json
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Interaction, Journey, Prospect, Resident
from app.models.base import utcnow
from app.repositories.scope import Scope
from app.services.errors import DomainError


def record_interaction(
    session: Session,
    scope: Scope,
    *,
    event_id: str,
    customer_kind: str,
    customer_id: str,
    journey_id: str | None,
    message: str | None = None,
    event_type: str = "MESSAGE",
    received_at: datetime | None = None,
    operation_payload: dict | None = None,
) -> tuple[Interaction, bool]:
    if customer_kind not in {"PROSPECT", "RESIDENT"} or not event_id or len(event_id) > 100:
        raise DomainError("INVALID_ARGUMENT", "Invalid interaction identity.", 422)
    if message is not None and (not message.strip() or len(message) > 4000):
        raise DomainError("INVALID_ARGUMENT", "Invalid synthetic message.", 422)
    customer = scope.get(
        session, Prospect if customer_kind == "PROSPECT" else Resident, customer_id
    )
    if journey_id:
        journey = scope.get(session, Journey, journey_id)
        matches = (
            journey.prospect_id == customer.id
            if customer_kind == "PROSPECT"
            else journey.apartment_id == customer.apartment_id
        )
        if not matches or journey.property_id != customer.property_id:
            raise DomainError("SUBJECT_MISMATCH", "Interaction does not belong to this journey.")
    payload = {
        "customer_kind": customer_kind,
        "customer_id": customer_id,
        "journey_id": journey_id,
        "message": message,
        "event_type": event_type,
    }
    if operation_payload is not None:
        payload["operation_payload"] = operation_payload
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
    existing = session.scalar(
        select(Interaction).where(Interaction.event_id == event_id, *scope.filters(Interaction))
    )
    if existing:
        if existing.payload_hash != digest:
            raise DomainError("IDEMPOTENCY_CONFLICT", "Event ID already has a different payload.")
        return existing, False
    interaction = Interaction(
        **scope.values(customer.property_id),
        event_id=event_id,
        prospect_id=customer_id if customer_kind == "PROSPECT" else None,
        resident_id=customer_id if customer_kind == "RESIDENT" else None,
        journey_id=journey_id,
        message=message,
        event_type=event_type,
        payload_hash=digest,
        received_at=received_at or utcnow(),
        processing_status="COMPLETED",
    )
    session.add(interaction)
    session.flush()
    return interaction, True
