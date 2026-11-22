from datetime import timedelta
from uuid import uuid4

import networkx as nx
import pytest
from app.context.graph import build_projection
from app.context.leasing import retrieve_leasing_context
from app.models import Apartment, AuditEvent, Interaction, Prospect
from app.seed_ids import fixture_id
from app.services.apartment_matching import eligibility_reasons, find_alternatives
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from conftest import ANCHOR, PROPERTY_IDS
from sqlalchemy import select

PROSPECT = fixture_id("prospect:3")
JOURNEY = fixture_id("leasing:3")


def test_saved_preferences_select_only_eligible_apartment(m2_store):
    with m2_store.session() as session:
        result = find_alternatives(session, m2_store.scope(PROPERTY_IDS), PROSPECT)
    assert result["total"] == 1 and not result["has_more"]
    selected = result["items"][0]
    assert selected["apartment"]["id"] == fixture_id("apartment:102")
    assert selected["apartment"]["monthly_rent_cents"] == 170000
    assert selected["score"] == 5000
    assert len(selected["rationale"]) == 4
    assert result["exclusions"]["UNAVAILABLE"] == 2
    assert result["exclusions"]["OVER_BUDGET"] == 2
    assert result["exclusions"]["ORIGINAL_APARTMENT"] == 1


def test_budget_boundary_bedrooms_pets_and_original_unit(m2_store):
    with m2_store.session(write=True) as session:
        scope = m2_store.scope(PROPERTY_IDS)
        prospect = scope.get(session, Prospect, PROSPECT)
        apartment = scope.get(session, Apartment, fixture_id("apartment:102"))
        prospect.budget_cents = apartment.monthly_rent_cents
        assert eligibility_reasons(prospect, apartment) == []
        prospect.budget_cents -= 1
        assert eligibility_reasons(prospect, apartment) == ["OVER_BUDGET"]
        prospect.budget_cents += 1
        apartment.bedrooms = 2
        apartment.pets_allowed = False
        assert eligibility_reasons(prospect, apartment) == ["BEDROOM_MISMATCH", "PETS_NOT_ALLOWED"]
        apartment.bedrooms, apartment.pets_allowed = 1, True
        prospect.interested_apartment_id = apartment.id
        assert eligibility_reasons(prospect, apartment) == ["ORIGINAL_APARTMENT"]
        assert find_alternatives(session, scope, PROSPECT)["total"] == 0


def test_matching_ranks_all_inventory_then_limits_the_response(m2_store):
    with m2_store.session(write=True) as session:
        scope = m2_store.scope(PROPERTY_IDS)
        identifiers = []
        for number in range(25):
            identifier = str(uuid4())
            identifiers.append(identifier)
            session.add(
                Apartment(
                    **scope.values(PROPERTY_IDS[0]),
                    id=identifier,
                    unit_label=f"Extra-{number}",
                    monthly_rent_cents=160000,
                    bedrooms=1,
                    pets_allowed=True,
                    availability="AVAILABLE",
                )
            )
        result = find_alternatives(session, scope, PROSPECT)
        assert result["total"] == 26 and result["has_more"]
        assert [item["apartment"]["id"] for item in result["items"]] == sorted(identifiers)[:20]


def test_context_contains_saved_relationships_in_two_hops(m2_store):
    with m2_store.session() as session:
        context = retrieve_leasing_context(
            session, m2_store.scope(PROPERTY_IDS), fixture_id("leasing:2"), at=ANCHOR
        )
    kinds = {item["kind"] for item in context["nodes"]}
    assert {"Prospect", "Property", "Apartment", "Journey", "Interaction", "LeasingOffer"} <= kinds
    relations = {(edge["source"], edge["target"], edge["kind"]) for edge in context["edges"]}
    assert (fixture_id("prospect:2"), PROPERTY_IDS[0], "BELONGS_TO") in relations
    assert (fixture_id("offer:2"), fixture_id("apartment:102"), "FOR_APARTMENT") in relations
    assert (fixture_id("leasing:2"), fixture_id("offer:2"), "OFFERED_ALTERNATIVE") in relations
    graph = build_projection(
        ((node["id"], node["kind"]) for node in context["nodes"]), relations
    ).to_undirected()
    assert all(
        min(nx.shortest_path_length(graph, root, node) for root in context["roots"]) <= 2
        for node in graph
    )
    assert not context["truncated"]


def test_context_rebuilds_after_inventory_change(m2_store):
    with m2_store.session() as session:
        before = retrieve_leasing_context(session, m2_store.scope(PROPERTY_IDS), JOURNEY, at=ANCHOR)
    assert before["alternatives"]["total"] == 1
    with m2_store.session(write=True) as session:
        apartment = session.get(Apartment, fixture_id("apartment:102"))
        apartment.availability, apartment.version = "UNAVAILABLE", apartment.version + 1
    with m2_store.session() as session:
        after = retrieve_leasing_context(session, m2_store.scope(PROPERTY_IDS), JOURNEY, at=ANCHOR)
    assert after["alternatives"]["total"] == 0
    changed = next(item for item in after["nodes"] if item["id"] == fixture_id("apartment:102"))
    assert changed["fields"]["availability"] == "UNAVAILABLE" and changed["version"] == 1


def test_history_and_inventory_are_bounded_with_visible_omissions(m2_store):
    with m2_store.session(write=True) as session:
        scope = m2_store.scope(PROPERTY_IDS)
        for number in range(25):
            interaction, _ = record_interaction(
                session,
                scope,
                event_id=f"context:{number}",
                customer_kind="PROSPECT",
                customer_id=PROSPECT,
                journey_id=JOURNEY,
                message="Synthetic history " + "x" * 500,
                received_at=ANCHOR + timedelta(seconds=number),
            )
            session.add(
                AuditEvent(
                    **scope.values(PROPERTY_IDS[0]),
                    journey_id=JOURNEY,
                    interaction_id=interaction.id,
                    sequence=100 + number,
                    kind="CONTEXT_RETRIEVED",
                    occurred_at=ANCHOR,
                )
            )
            session.add(
                Apartment(
                    **scope.values(PROPERTY_IDS[0]),
                    unit_label=f"Bound-{number}",
                    monthly_rent_cents=160000,
                    bedrooms=1,
                    pets_allowed=True,
                    availability="AVAILABLE",
                )
            )
        context = retrieve_leasing_context(session, scope, JOURNEY, at=ANCHOR)
    assert context["truncated"]
    assert context["omitted_counts"]["interactions"] == 17
    assert context["omitted_counts"]["audit_events"] == 17
    assert context["omitted_counts"]["inventory"] == 10
    assert context["alternatives"]["has_more"]
    assert len(context["nodes"]) <= 50 and len(context["edges"]) <= 100
    interactions = [item for item in context["nodes"] if item["kind"] == "Interaction"]
    assert len(interactions) == 10
    assert all(len(item["fields"]["message_excerpt"]) == 300 for item in interactions)


def test_missing_and_cross_scope_context_fail_visibly(m2_store):
    with m2_store.session() as session:
        with pytest.raises(DomainError, match="not found"):
            retrieve_leasing_context(session, m2_store.scope(PROPERTY_IDS), str(uuid4()), at=ANCHOR)
        with pytest.raises(DomainError, match="not found"):
            retrieve_leasing_context(session, m2_store.scope(()), JOURNEY, at=ANCHOR)
        with pytest.raises(DomainError, match="leasing journey"):
            retrieve_leasing_context(
                session, m2_store.scope(PROPERTY_IDS), fixture_id("maintenance:3"), at=ANCHOR
            )
        assert session.scalar(select(Interaction.id)) is not None
