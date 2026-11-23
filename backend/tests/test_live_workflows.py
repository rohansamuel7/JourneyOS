import json
from types import SimpleNamespace

import pytest
from app.agent.live_adapter import LiveModelAdapter
from app.models import AgentRun, Apartment, AuditEvent, Journey, LeasingOffer, WorkOrder
from app.seed_ids import fixture_id
from app.services.live_workflow_offline import OfflineLedger, OfflineResponses
from app.services.live_workflow_support import LeasingDecision
from sqlalchemy import func, select
from test_leasing_workflow import rejection
from test_maintenance_workflow import report


def adapter_for(client, **kwargs):
    scripted = OfflineResponses(**kwargs)
    client.app.state.model_adapter = LiveModelAdapter(
        model="gpt-6.1-terra", ledger=OfflineLedger(), client=scripted
    )
    return scripted


@pytest.mark.parametrize(
    "concern,message",
    [
        ("pricing", "The monthly amount is beyond what I can manage."),
        ("bedroom", "I cannot fit my family into this layout."),
        ("location", "This part of the property isn't convenient for me."),
        ("pricing", "Nothing here is affordable to me."),
    ],
)
def test_live_leasing_uses_ai_intent_and_validated_inventory(leasing_api, concern, message):
    client, store, _ = leasing_api
    no_inventory = message.startswith("Nothing")
    if no_inventory:
        with store.session(write=True) as session:
            session.get(Apartment, fixture_id("apartment:102")).availability = "UNAVAILABLE"
    scripted = adapter_for(client, concern=concern, no_inventory=no_inventory)
    response = rejection(client, message=message)
    assert response.status_code == 201
    result = response.json()
    assert result["outcome"] == ("NO_ELIGIBLE_ALTERNATIVE" if no_inventory else "OFFER_CREATED")
    with store.session() as session:
        journey = session.get(Journey, fixture_id("leasing:3"))
        assert journey.recovered_at is None
        assert journey.state == ("AT_RISK" if no_inventory else "ALTERNATIVE_OFFERED")
        run = session.get(AgentRun, result["run_id"])
        assert (
            run.usage_json["mode"] == "LIVE" and run.usage_json["actual_usage"]["input_tokens"] > 0
        )
        assert run.limits_json["model_calls"] <= 3 and run.limits_json["tool_calls"] <= 8
        assert run.decision_summary_json["intent"] == concern
        if not no_inventory:
            offer = session.get(LeasingOffer, result["offer_id"])
            assert offer.apartment_id == fixture_id("apartment:102")
            assert offer.quoted_rent_cents == 170000 and offer.message == result["reply"]
            assert offer.message.startswith("Thanks for ")
    calls_before = len(scripted.calls)
    assert rejection(client, message=message).json() == result
    assert len(scripted.calls) == calls_before


@pytest.mark.parametrize(
    "message,expected",
    [
        ("The kitchen sink is dripping slowly.", "NEW_ORDER"),
        ("The kitchen outlet is sparking.", "NEW_ORDER"),
        ("Water is pouring continuously from the kitchen ceiling.", "NEW_ORDER"),
        ("The bathroom sink is still dripping, the same leak.", "DUPLICATE_PREVENTED"),
    ],
)
def test_live_maintenance_retains_authoritative_policy_and_outcomes(
    maintenance_api, message, expected
):
    client, store, _ = maintenance_api
    scripted = adapter_for(client)
    result = report(client, message).json()
    assert result["outcome"] == expected and result["run_status"] == "SUCCEEDED"
    assert result["reply"].startswith("Thank you for explaining")
    with store.session() as session:
        order = session.get(WorkOrder, result["work_order_id"])
        assert order.status in {"OPEN", "IN_PROGRESS"} and order.resolved_at is None
        if "sparking" in message or "pouring" in message:
            assert order.priority == "URGENT" and order.escalated_at
            assert result["triage"]["severity"] == "EMERGENCY"
            assert "emergency services" in result["reply"]
        if expected == "DUPLICATE_PREVENTED":
            assert order.id == fixture_id("work-order:3")
            assert session.scalar(select(func.count()).select_from(WorkOrder)) == 3
        run = session.get(AgentRun, result["run_id"])
        assert (
            run.usage_json["actual_usage"]
            and run.decision_summary_json["ai_extraction"]["category"]
            == result["triage"]["category"]
        )
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.tool_name == "get_work_order_context")
            )
            == 1
        )
    calls_before = len(scripted.calls)
    assert report(client, message).json() == result
    assert len(scripted.calls) == calls_before


@pytest.mark.parametrize("claim", ["Everything has been repaired.", "We sent a technician."])
def test_live_maintenance_ignores_unverified_completion_and_dispatch_claims(maintenance_api, claim):
    client, store, _ = maintenance_api
    adapter_for(client, unsafe_reply=claim)
    result = report(client, "The kitchen outlet is sparking.").json()
    assert result["error"] is None and result["run_status"] == "SUCCEEDED"
    assert claim not in result["reply"]
    with store.session() as session:
        order = session.get(WorkOrder, result["work_order_id"])
        assert order.priority == "URGENT" and order.escalated_at and order.resolved_at is None


@pytest.mark.parametrize("requests_offer", [True, False])
def test_live_model_cannot_treat_acceptance_as_a_new_offer(leasing_api, requests_offer):
    client, store, _ = leasing_api
    adapter_for(client, concern="pricing", no_inventory=not requests_offer)
    result = rejection(client, message="Yes, I accept this apartment.").json()
    assert result["outcome"] == "CONFIRMATION_REQUIRED"
    assert result["error"] == ("CONFIRMATION_REQUIRED" if requests_offer else None)
    assert result["offer_id"] is None
    with store.session() as session:
        journey = session.get(Journey, fixture_id("leasing:3"))
        assert journey.state == "ACTIVE" and journey.recovered_at is None


@pytest.mark.parametrize("failure", ["tools", "deadline"])
def test_live_postdecision_budget_failure_saves_terminal_outcome_and_usage(leasing_api, failure):
    client, store, _ = leasing_api

    class FinalDecisionAdapter:
        is_live, model = True, "offline-model"

        async def execute(self, *, budget, **kwargs):
            if failure == "tools":
                for _ in range(7):
                    budget.tool()
            else:
                budget.started -= 61
            return SimpleNamespace(
                payload=LeasingDecision(
                    intent="pricing",
                    apartment_id=None,
                    rent_cents=None,
                    reply_text="Proposed copy.",
                    decision_summary="Pricing concern.",
                ),
                usage={"actual_usage": {"input_tokens": 1, "output_tokens": 1}},
                tool_events=[],
            )

    client.app.state.model_adapter = FinalDecisionAdapter()
    response = rejection(client)
    assert response.status_code == 201
    result = response.json()
    assert result["error"] == ("TOOL_LIMIT" if failure == "tools" else "RUN_TIMEOUT")
    assert result["run_status"] in {"FAILED", "TIMED_OUT"}
    with store.session() as session:
        run = session.get(AgentRun, result["run_id"])
        assert run.status != "RUNNING" and run.usage_json["actual_usage"]["input_tokens"] == 1
    assert rejection(client).json() == result


def test_live_unverified_inventory_and_guarantee_prose_is_not_published(leasing_api):
    client, store, _ = leasing_api

    class InventedCopy(OfflineResponses):
        async def create(self, **payload):
            response = await super().create(**payload)
            if response.output_text:
                output = json.loads(response.output_text)
                output["reply_text"] += " Ocean view and a guaranteed lease are included."
                response.output_text = json.dumps(output)
            return response

    client.app.state.model_adapter = LiveModelAdapter(
        model="gpt-6.1-terra", ledger=OfflineLedger(), client=InventedCopy(concern="pricing")
    )
    result = rejection(client).json()
    assert result["outcome"] == "OFFER_CREATED" and result["error"] is None
    assert "Ocean view" not in result["reply"] and "guaranteed" not in result["reply"]
    with store.session() as session:
        run = session.get(AgentRun, result["run_id"])
        proposal = run.evidence_json[-1]["unverified_model_output"]["reply_text"]
        assert "Ocean view" in proposal
        assert session.get(LeasingOffer, result["offer_id"]).message == result["reply"]


def test_live_manual_offer_preserves_nonfirst_explicit_selection(leasing_api):
    client, store, _ = leasing_api
    with store.session(write=True) as session:
        session.get(Apartment, fixture_id("apartment:102")).availability = "UNAVAILABLE"
    assert rejection(client).json()["outcome"] == "NO_ELIGIBLE_ALTERNATIVE"
    with store.session(write=True) as session:
        session.get(Apartment, fixture_id("apartment:102")).availability = "AVAILABLE"
        other = session.get(Apartment, fixture_id("apartment:103"))
        other.monthly_rent_cents, other.bedrooms, other.pets_allowed = 160000, 1, True
    scripted = adapter_for(client, concern="pricing")
    journey_id = fixture_id("leasing:3")
    version = client.get(f"/api/v1/journeys/{journey_id}").json()["journey"]["version"]
    response = client.post(
        f"/api/v1/journeys/{journey_id}/offers",
        json={
            "event_id": "manual:nonfirst",
            "apartment_id": fixture_id("apartment:102"),
            "expected_journey_version": version,
        },
    )
    assert response.status_code == 201
    result = response.json()
    context = json.loads(scripted.calls[0]["input"][0]["content"])["context"]
    assert context["eligible_alternatives"][0]["id"] == fixture_id("apartment:103")
    assert context["requested_apartment_id"] == fixture_id("apartment:102")
    with store.session() as session:
        assert session.get(LeasingOffer, result["offer_id"]).apartment_id == fixture_id(
            "apartment:102"
        )


def test_live_offer_does_not_reread_inventory_after_final_response(leasing_api, monkeypatch):
    from app.services import live_workflow_leasing

    client, _, _ = leasing_api
    finished = [False]
    original = live_workflow_leasing.retrieve_leasing_context

    def guarded_context(*args, **kwargs):
        assert not finished[0], "Final offer reply must not trigger another inventory query"
        return original(*args, **kwargs)

    class FinalResponse(OfflineResponses):
        async def create(self, **payload):
            response = await super().create(**payload)
            finished[0] = bool(response.output_text)
            return response

    monkeypatch.setattr(live_workflow_leasing, "retrieve_leasing_context", guarded_context)
    client.app.state.model_adapter = LiveModelAdapter(
        model="gpt-6.1-terra", ledger=OfflineLedger(), client=FinalResponse(concern="pricing")
    )
    result = rejection(client).json()
    assert result["outcome"] == "OFFER_CREATED" and result["error"] is None
