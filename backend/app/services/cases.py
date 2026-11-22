"""Atomic persistence for already-classified reports, not model/safety orchestration."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Interaction, Journey, MaintenanceRequest, Resident, WorkOrder
from app.models.maintenance import CATEGORIES, LOCATIONS
from app.repositories.scope import Scope
from app.services.errors import DomainError
from app.services.journeys import append_audit, create_journey, transition_journey
from app.services.maintenance_records import find_existing_order, link_duplicate


def persist_maintenance_case(
    session: Session,
    scope: Scope,
    interaction: Interaction,
    *,
    category: str,
    location: str,
    triage: dict | None = None,
    at=None,
) -> WorkOrder | None:
    resident = scope.get(session, Resident, interaction.resident_id)
    if category not in CATEGORIES or location not in LOCATIONS:
        raise DomainError("INVALID_ARGUMENT", "Report classification is invalid.", 422)
    replay = session.scalar(
        select(MaintenanceRequest).where(
            MaintenanceRequest.interaction_id == interaction.id, *scope.filters(MaintenanceRequest)
        )
    )
    if replay:
        if (replay.category, replay.location) != (category, location):
            raise DomainError(
                "IDEMPOTENCY_CONFLICT", "Stored classification cannot change on replay."
            )
        return scope.get(session, WorkOrder, replay.work_order_id) if replay.work_order_id else None
    at = at or interaction.received_at
    confident = (
        triage["confident"]
        if triage
        else category != "OTHER" and location not in {"UNKNOWN", "OTHER"}
    )
    urgent = triage is not None and triage["urgency"] == "URGENT"
    existing = find_existing_order(session, scope, resident, category, location, triage)
    if existing:
        journey = scope.get(session, Journey, existing.journey_id)
        interaction.journey_id = journey.id
    else:
        journey = create_journey(session, scope, interaction, "MAINTENANCE")
    if triage:
        append_audit(
            session,
            scope,
            journey,
            interaction,
            kind="URGENCY_CLASSIFIED",
            at=at,
            result_json=triage,
        )
    if not existing:
        transition_journey(
            session,
            scope,
            journey.id,
            "TRIAGED",
            interaction,
            expected_version=journey.version,
            at=at,
        )
    request = MaintenanceRequest(
        **scope.values(resident.property_id),
        interaction_id=interaction.id,
        resident_id=resident.id,
        apartment_id=resident.apartment_id,
        journey_id=journey.id,
        category=category,
        location=location,
        urgency=triage["urgency"] if triage else "REVIEW" if not confident else "NORMAL",
        rule_version=triage["policy_version"] if triage else "mvp-1",
        triage_json=triage,
        outcome="NEEDS_REVIEW",
        matched_rule_ids=triage["matched_rule_ids"] if triage else [],
    )
    session.add(request)
    session.flush()
    if existing:
        link_duplicate(session, scope, request.id, existing.id, at=at)
        return existing
    if not confident and not urgent:
        return None
    incident_key = category + ":" + location
    if triage:
        incident_key = (
            incident_key + ":" + triage["asset"]
            if confident and not triage["separate_incident"]
            else "request:" + request.id
        )
    order = WorkOrder(
        **scope.values(resident.property_id),
        journey_id=journey.id,
        original_request_id=request.id,
        apartment_id=resident.apartment_id,
        incident_key=incident_key,
        category=category,
        location=location,
        status="OPEN",
        priority="URGENT" if urgent else "NORMAL",
        created_at=at,
        details_json={"severity": triage["severity"]} if triage else None,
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
        expected_version=journey.version,
        at=at,
    )
    return order
