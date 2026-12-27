"""Idempotency belongs to DataStore.seed; this fixture writes only synthetic records."""

from datetime import datetime, timedelta

from faker import Faker
from sqlalchemy.orm import Session

from app.models import (
    Apartment,
    LeasingOffer,
    MaintenanceRequest,
    Property,
    Prospect,
    Resident,
    WorkOrder,
)
from app.repositories.scope import Scope
from app.seed_ids import fixture_id
from app.services.interactions import record_interaction
from app.services.journeys import create_journey, transition_journey
from app.services.maintenance_records import link_duplicate


def seed_demo(session: Session, scope: Scope, anchor: datetime) -> None:
    property_id = fixture_id("property:juniper")
    scope.require_property(property_id)
    fields = scope.values(property_id)
    root_fields = {key: value for key, value in fields.items() if key != "property_id"}
    session.add(Property(id=property_id, name="Juniper Court (synthetic)", **root_fields))
    session.flush()
    for label, rent, available in [
        ("101", 190000, True),
        ("102", 170000, True),
        ("103", 180000, True),
        ("104", 160000, False),
        ("201", 165000, False),
    ]:
        session.add(
            Apartment(
                id=fixture_id("apartment:" + label),
                unit_label=label,
                monthly_rent_cents=rent,
                bedrooms=1,
                pets_allowed=True,
                availability="AVAILABLE" if available else "UNAVAILABLE",
                **fields,
            )
        )
    session.flush()
    fake = Faker()
    fake.seed_instance(21)
    for number in range(1, 4):
        session.add(
            Prospect(
                id=fixture_id(f"prospect:{number}"),
                display_name=f"Demo prospect {fake.unique.bothify('##??').upper()}",
                budget_cents=175000,
                required_bedrooms=1,
                pets_required=True,
                interested_apartment_id=fixture_id("apartment:101"),
                **fields,
            )
        )
    resident_id = fixture_id("resident:1")
    session.add(
        Resident(
            id=resident_id,
            apartment_id=fixture_id("apartment:201"),
            display_name="Demo resident 001",
            **fields,
        )
    )
    session.flush()

    def event(label, customer_kind, customer_id, journey, minutes, event_type="MESSAGE"):
        interaction, _new = record_interaction(
            session,
            scope,
            event_id="seed:" + label,
            customer_kind=customer_kind,
            customer_id=customer_id,
            journey_id=journey.id if journey else None,
            event_type=event_type,
            message="Synthetic fixture: " + label,
            received_at=anchor + timedelta(minutes=minutes),
        )
        return interaction

    def advance(journey, target, minutes, event_type="MESSAGE"):
        kind = "PROSPECT" if journey.prospect_id else "RESIDENT"
        customer_id = journey.prospect_id or journey.resident_id
        interaction = event(
            f"{journey.id}:{target}", kind, customer_id, journey, minutes, event_type
        )
        transition_journey(
            session,
            scope,
            journey.id,
            target,
            interaction,
            expected_version=journey.version,
            at=interaction.received_at,
        )
        return interaction

    for number in range(1, 4):
        prospect_id = fixture_id(f"prospect:{number}")
        initial = event(
            f"leasing:{number}", "PROSPECT", prospect_id, None, -1440 if number == 3 else -120
        )
        journey = create_journey(
            session, scope, initial, "LEASING", identifier=fixture_id(f"leasing:{number}")
        )
        advance(journey, "ACTIVE", -1439 if number == 3 else -119)
        if number == 3:
            continue
        advance(journey, "AT_RISK", -110)
        offer_event = event(
            f"offer:{number}", "PROSPECT", prospect_id, journey, -40 if number == 1 else -2
        )
        # The accepted offer has an apartment of its own, because nobody else can get that one.
        label, rent = ("104", 160000) if number == 1 else ("102", 170000)
        offer = LeasingOffer(
            id=fixture_id(f"offer:{number}"),
            journey_id=journey.id,
            prospect_id=prospect_id,
            apartment_id=fixture_id("apartment:" + label),
            source_interaction_id=offer_event.id,
            quoted_rent_cents=rent,
            created_at=offer_event.received_at,
            expires_at=offer_event.received_at + timedelta(minutes=15),
            **fields,
        )
        session.add(offer)
        session.flush()
        transition_journey(
            session,
            scope,
            journey.id,
            "ALTERNATIVE_OFFERED",
            offer_event,
            expected_version=journey.version,
            at=offer_event.received_at,
        )
        if number == 1:
            offer.status, offer.accepted_at = "ACCEPTED", anchor - timedelta(minutes=30)
            advance(journey, "RECOVERED", -30, "ACCEPT_OFFER")

    for number, category, duration in [
        (1, "HVAC", 30),
        (2, "PLUMBING_OTHER", 90),
        (3, "WATER_LEAK", None),
    ]:
        reported = -60 if number == 1 else -120 if number == 2 else -180
        initial = event(f"maintenance:{number}", "RESIDENT", resident_id, None, reported)
        journey = create_journey(
            session, scope, initial, "MAINTENANCE", identifier=fixture_id(f"maintenance:{number}")
        )
        advance(journey, "TRIAGED", reported + 1)
        request = MaintenanceRequest(
            id=fixture_id(f"request:{number}"),
            interaction_id=initial.id,
            resident_id=resident_id,
            apartment_id=journey.apartment_id,
            journey_id=journey.id,
            category=category,
            location="BATHROOM",
            urgency="NORMAL",
            rule_version="mvp-1",
            matched_rule_ids=[],
            outcome="NEW_ORDER",
            **fields,
        )
        session.add(request)
        session.flush()
        order = WorkOrder(
            id=fixture_id(f"work-order:{number}"),
            journey_id=journey.id,
            original_request_id=request.id,
            apartment_id=journey.apartment_id,
            incident_key=category + ":BATHROOM",
            category=category,
            location="BATHROOM",
            status="OPEN",
            priority="NORMAL",
            created_at=anchor + timedelta(minutes=reported + 2),
            **fields,
        )
        session.add(order)
        session.flush()
        request.work_order_id = order.id
        advance(journey, "WORK_ORDER_CREATED", reported + 2)
        advance(journey, "IN_PROGRESS", reported + 5, "START_WORK")
        if duration:
            advance(journey, "RESOLVED", reported + duration, "RESOLVE_WORK")
            if number == 2:
                advance(journey, "CLOSED", reported + duration + 10, "CLOSE_WORK")
        else:
            for duplicate, minute in [(1, -60), (2, -45)]:
                interaction = event(
                    f"duplicate:{duplicate}", "RESIDENT", resident_id, journey, minute
                )
                duplicate_request = MaintenanceRequest(
                    id=fixture_id(f"duplicate:{duplicate}"),
                    interaction_id=interaction.id,
                    resident_id=resident_id,
                    apartment_id=journey.apartment_id,
                    journey_id=journey.id,
                    category=category,
                    location="BATHROOM",
                    urgency="NORMAL",
                    rule_version="mvp-1",
                    matched_rule_ids=[],
                    outcome="NEEDS_REVIEW",
                    **fields,
                )
                session.add(duplicate_request)
                session.flush()
                link_duplicate(
                    session, scope, duplicate_request.id, order.id, at=interaction.received_at
                )
