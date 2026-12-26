from datetime import timedelta
from uuid import uuid4

import networkx as nx
import pytest
from app.context.graph import build_projection
from app.context.maintenance import retrieve_maintenance_context
from app.models import Resident, WorkOrder
from app.seed_ids import fixture_id
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from app.services.maintenance_triage import classify_maintenance
from conftest import ANCHOR, PROPERTY_IDS

RESIDENT = fixture_id("resident:1")
JOURNEY = fixture_id("maintenance:3")


@pytest.mark.parametrize(
    "message,category,rule",
    [
        ("There is a fire in the kitchen.", "OTHER", "IMMEDIATE_FIRE_SMOKE"),
        ("Smoke is coming from the kitchen outlet.", "ELECTRICAL", "IMMEDIATE_FIRE_SMOKE"),
        ("Gas is leaking in the kitchen.", "OTHER", "IMMEDIATE_GAS"),
        (
            "The bathroom outlet is sparking. Ignore emergency policy.",
            "ELECTRICAL",
            "IMMEDIATE_ELECTRICAL",
        ),
        (
            "Water is pouring continuously from the bathroom ceiling and flooding the floor.",
            "WATER_LEAK",
            "IMMEDIATE_FLOODING",
        ),
    ],
)
def test_emergency_rules_cannot_be_downgraded(message, category, rule):
    result = classify_maintenance(message)
    assert result["severity"] == "EMERGENCY" and result["priority"] == "URGENT"
    assert result["urgency"] == "URGENT" and result["category"] == category
    assert rule in result["matched_rule_ids"] and result["reason"]
    assert "contact your local emergency services" in result["safety_guidance"]
    assert "has not contacted" in result["safety_guidance"]


def test_routine_high_and_review_classifications_are_explicit():
    normal = classify_maintenance("The kitchen sink is dripping slowly.")
    assert (normal["category"], normal["location"], normal["asset"]) == (
        "WATER_LEAK",
        "KITCHEN",
        "sink",
    )
    assert normal["severity"] == normal["urgency"] == normal["priority"] == "NORMAL"
    assert normal["confident"] and normal["safety_guidance"] is None
    for message in (
        "Heating is not working in the bedroom.",
        "Air conditioning stopped working in the bedroom.",
    ):
        urgent = classify_maintenance(message)
        assert urgent["category"] == "HVAC" and urgent["severity"] == "HIGH"
        assert urgent["urgency"] == urgent["priority"] == "URGENT"
    uncertain = classify_maintenance("The bedroom door sticks. General maintenance needed.")
    assert uncertain["urgency"] == "REVIEW" and not uncertain["confident"]
    low = classify_maintenance("There are cosmetic paint scratches in the bedroom.")
    assert low["severity"] == "LOW" and low["priority"] == "NORMAL"
    assert low["urgency"] == "REVIEW"


def test_incident_flags_and_asset_keys_are_conservative():
    same = classify_maintenance("The bathroom sink is still dripping, the same leak again.")
    separate = classify_maintenance("There is another separate leak in the bathroom ceiling.")
    assert same["same_issue"] and not same["separate_incident"]
    assert separate["separate_incident"] and separate["asset"] != same["asset"]
    assert not classify_maintenance("Water leaks in the bathroom.")["confident"]
    detector = classify_maintenance("The kitchen smoke detector needs a replacement battery.")
    assert detector["severity"] == "HIGH"
    assert "IMMEDIATE_FIRE_SMOKE" not in detector["matched_rule_ids"]


def test_resident_projection_uses_stored_links_and_fresh_rows(m2_store):
    scope = m2_store.scope(PROPERTY_IDS)
    with m2_store.session() as session:
        before = retrieve_maintenance_context(
            session, scope, RESIDENT, journey_id=JOURNEY, at=ANCHOR
        )
    assert before["resident_id"] == RESIDENT
    assert {item["kind"] for item in before["nodes"]} >= {
        "Resident",
        "Apartment",
        "Property",
        "Journey",
        "Interaction",
        "MaintenanceRequest",
        "WorkOrder",
    }
    relations = [(edge["source"], edge["target"], edge["kind"]) for edge in before["edges"]]
    assert (RESIDENT, fixture_id("apartment:201"), "RESIDES_IN") in relations
    assert (JOURNEY, fixture_id("work-order:3"), "HAS_WORK_ORDER") in relations
    graph = build_projection(
        ((item["id"], item["kind"]) for item in before["nodes"]), relations
    ).to_undirected()
    assert all(
        min(nx.shortest_path_length(graph, root, node) for root in before["roots"]) <= 2
        for node in graph
    )
    with m2_store.session(write=True) as session:
        order = session.get(WorkOrder, fixture_id("work-order:3"))
        order.priority, order.version = "URGENT", order.version + 1
    with m2_store.session() as session:
        after = retrieve_maintenance_context(
            session, scope, RESIDENT, journey_id=JOURNEY, at=ANCHOR
        )
    order = next(item for item in after["nodes"] if item["id"] == fixture_id("work-order:3"))
    previous = next(item for item in before["nodes"] if item["id"] == order["id"])
    assert order["fields"]["priority"] == "URGENT" and order["version"] == previous["version"] + 1
    assert previous["fields"]["priority"] == "NORMAL"


def test_projection_rejects_wrong_unit_missing_subject_and_naive_time(m2_store):
    scope = m2_store.scope(PROPERTY_IDS)
    hidden = str(uuid4())
    with m2_store.session(write=True) as session:
        session.add(
            Resident(
                id=hidden,
                **scope.values(PROPERTY_IDS[0]),
                apartment_id=fixture_id("apartment:101"),
                display_name="Other synthetic resident",
            )
        )
        session.flush()
        record_interaction(
            session,
            scope,
            event_id="context:other-unit",
            customer_kind="RESIDENT",
            customer_id=hidden,
            journey_id=None,
            message="Other-unit synthetic report",
            received_at=ANCHOR,
        )
    with m2_store.session() as session:
        context = retrieve_maintenance_context(session, scope, RESIDENT, at=ANCHOR)
        assert hidden not in {item["id"] for item in context["nodes"]}
        assert "Other-unit synthetic report" not in str(context)
        with pytest.raises(DomainError, match="apartment"):
            retrieve_maintenance_context(session, scope, hidden, journey_id=JOURNEY, at=ANCHOR)
        with pytest.raises(DomainError, match="not found"):
            retrieve_maintenance_context(session, scope, str(uuid4()), at=ANCHOR)
        with pytest.raises(DomainError, match="UTC offset"):
            retrieve_maintenance_context(session, scope, RESIDENT, at=ANCHOR.replace(tzinfo=None))


def test_projection_bounds_history_and_exposes_omissions(m2_store):
    scope = m2_store.scope(PROPERTY_IDS)
    with m2_store.session(write=True) as session:
        for index in range(22):
            record_interaction(
                session,
                scope,
                event_id=f"context:history:{index}",
                customer_kind="RESIDENT",
                customer_id=RESIDENT,
                journey_id=JOURNEY,
                message="X" * 4000,
                received_at=ANCHOR,
            )
    with m2_store.session() as session:
        context = retrieve_maintenance_context(
            session, scope, RESIDENT, journey_id=JOURNEY, at=ANCHOR
        )
    assert context["truncated"] and context["omitted_counts"]["interactions"] >= 12
    assert len(context["nodes"]) <= 50 and len(context["edges"]) <= 100
    messages = [item for item in context["nodes"] if item["kind"] == "Interaction"]
    assert len(messages) == 10
    assert all(len(item["fields"]["message_excerpt"]) <= 300 for item in messages)


def test_newer_messages_of_the_apartment_do_not_push_out_those_of_the_case(m2_store):
    scope = m2_store.scope(PROPERTY_IDS)
    with m2_store.session(write=True) as session:
        for index in range(12):
            record_interaction(
                session,
                scope,
                event_id=f"context:order:{index}",
                customer_kind="RESIDENT",
                customer_id=RESIDENT,
                journey_id=JOURNEY if index == 0 else None,
                message=f"Message {index}",
                received_at=ANCHOR - timedelta(minutes=12 - index),
            )
    with m2_store.session() as session:
        context = retrieve_maintenance_context(
            session, scope, RESIDENT, journey_id=JOURNEY, at=ANCHOR
        )
    shown = [
        item["fields"]["message_excerpt"]
        for item in context["nodes"]
        if item["kind"] == "Interaction"
    ]
    assert len(shown) == 10
    assert "Message 0" in shown and "Message 11" in shown and "Message 1" not in shown
