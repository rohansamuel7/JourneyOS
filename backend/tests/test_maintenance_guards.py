from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

import pytest
from app.agent.leasing_bounds import LeasingBudget
from app.agent.maintenance_tools import dispatch_maintenance_tool
from app.agent.model import MockModelAdapter
from app.models import AgentRun, AuditEvent, Journey, Resident, WorkOrder
from app.seed_ids import fixture_id
from app.services.errors import DomainError
from app.services.maintenance_triage import classify_maintenance
from conftest import PROPERTY_IDS
from sqlalchemy import event, func, select
from sqlalchemy.exc import SQLAlchemyError
from test_maintenance_workflow import order_action, report


@pytest.mark.parametrize(
    "message", ["Gas is leaking in the apartment.", "There is smoke and fire."]
)
def test_emergency_unknowns_still_escalate(maintenance_api, message):
    client, store, _ = maintenance_api
    result = report(client, message).json()
    assert result["triage"]["severity"] == "EMERGENCY" and result["work_order_id"]
    with store.session() as session:
        order = session.get(WorkOrder, result["work_order_id"])
        assert order.incident_key.startswith("request:") and order.escalated_at
        assert order.priority == "URGENT" and order.status == "OPEN"


@pytest.mark.parametrize(
    "failure,code", [("invalid", "MODEL_INVALID"), ("timeout", "MODEL_TIMEOUT")]
)
def test_failed_mock_preserves_safety_effects(maintenance_api, failure, code):
    client, store, _ = maintenance_api

    class Adapter:
        async def maintenance_reply(self, request):
            if failure == "timeout":
                raise TimeoutError()
            return {"reply_text": "Everything is repaired. Emergency services were dispatched."}

    client.app.state.model_adapter = Adapter()
    result = report(client, "Electrical outlet sparking in the kitchen.").json()
    assert result["error"] == code and result["partial_effects"]
    assert "were dispatched" not in result["reply"]
    with store.session() as session:
        assert session.get(WorkOrder, result["work_order_id"]).escalated_at
        assert session.get(Journey, result["journey_id"]).resolved_at is None


def test_late_mock_does_not_erase_committed_safety_records(maintenance_api):
    client, store, now = maintenance_api

    class Late(MockModelAdapter):
        async def maintenance_reply(self, request):
            now[0] += timedelta(seconds=61)
            return await super().maintenance_reply(request)

    client.app.state.model_adapter = Late()
    result = report(client, "Electrical outlet sparking in the kitchen.").json()
    assert result["run_status"] == "TIMED_OUT" and result["partial_effects"]
    with store.session() as session:
        assert session.get(WorkOrder, result["work_order_id"]).priority == "URGENT"


def test_repeated_escalation_records_one_effect(maintenance_api):
    client, store, _ = maintenance_api
    result = report(client).json()
    order_id = result["work_order_id"]
    assert (
        order_action(
            client, order_id, "ESCALATE_WORK", "esc:1", "Urgent review confirmed"
        ).status_code
        == 201
    )
    repeated = order_action(client, order_id, "ESCALATE_WORK", "esc:2", "Repeated request")
    assert repeated.status_code == 201 and repeated.json()["outcome"] == "ALREADY_ESCALATED"
    with store.session() as session:
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(
                    AuditEvent.kind == "WORK_ORDER_ESCALATED",
                    AuditEvent.journey_id == result["journey_id"],
                )
            )
            == 1
        )


def test_safety_audit_failure_rolls_back_entire_urgent_transaction(maintenance_api):
    client, store, _ = maintenance_api

    def fail(mapper, connection, target):
        if target.kind == "WORK_ORDER_ESCALATED":
            raise SQLAlchemyError("synthetic storage diagnostic")

    event.listen(AuditEvent, "before_insert", fail)
    try:
        response = report(client, "Electrical outlet sparking in the kitchen.")
    finally:
        event.remove(AuditEvent, "before_insert", fail)
    assert response.status_code == 503 and response.json()["code"] == "SAFETY_ACTION_FAILED"
    assert "diagnostic" not in response.text
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 3
        assert session.scalar(select(func.count()).select_from(Journey)) == 6
        assert session.scalar(select(func.count()).select_from(AgentRun)) == 0


def test_invalid_resident_association_or_override_has_no_effect(maintenance_api):
    client, store, _ = maintenance_api
    assert report(client, apartment_id=fixture_id("apartment:101")).status_code == 403
    assert report(client, resident_id=str(uuid4())).status_code == 404
    assert report(client, extra={"journey_id": fixture_id("maintenance:3")}).status_code == 422
    assert report(client, extra={"priority": "NORMAL"}).status_code == 422
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(AgentRun)) == 0


def test_concurrent_reports_get_one_canonical_order(maintenance_api):
    client, store, _ = maintenance_api
    barrier = Barrier(2)

    def submit(number):
        barrier.wait(timeout=5)
        return report(client, event_id=f"race:{number}").json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(submit, [1, 2]))
    assert results[0]["work_order_id"] == results[1]["work_order_id"]
    assert sorted(item["outcome"] for item in results) == ["DUPLICATE_PREVENTED", "NEW_ORDER"]
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 4


def test_co_resident_is_preserved_other_apartment_stays_separate(maintenance_api):
    client, store, _ = maintenance_api
    original = report(client).json()
    other, elsewhere = str(uuid4()), str(uuid4())
    with store.session(write=True) as session:
        for identifier, apartment in [(other, "201"), (elsewhere, "101")]:
            session.add(
                Resident(
                    **store.scope(PROPERTY_IDS).values(PROPERTY_IDS[0]),
                    id=identifier,
                    apartment_id=fixture_id("apartment:" + apartment),
                    display_name="Synthetic co-resident",
                )
            )
    duplicate = report(client, event_id="co:resident", resident_id=other).json()
    separate = report(client, event_id="other:unit", resident_id=elsewhere).json()
    assert duplicate["work_order_id"] == original["work_order_id"]
    assert separate["work_order_id"] != original["work_order_id"]
    detail = client.get(f"/api/v1/work-orders/{original['work_order_id']}").json()
    assert {item["resident_id"] for item in detail["requests"]["items"]} == {
        fixture_id("resident:1"),
        other,
    }


def test_vague_request_needs_explicit_review_to_create_order(maintenance_api):
    client, _, _ = maintenance_api
    result = report(client, "General maintenance request for a cosmetic repair.").json()
    assert result["work_order_id"] is None and result["outcome"] == "NEEDS_REVIEW"
    journey = client.get(f"/api/v1/journeys/{result['journey_id']}").json()["journey"]
    response = client.post(
        f"/api/v1/maintenance-requests/{result['request_id']}/work-order",
        json={
            "event_id": "review:create",
            "expected_journey_version": journey["version"],
            "reason": "Operator reviewed the vague report; preserve a separate incident.",
        },
    )
    assert response.status_code == 201 and response.json()["work_order_id"]


def test_unknown_tool_attempt_is_counted(maintenance_api):
    _, store, _ = maintenance_api
    budget = LeasingBudget()
    with store.session() as session, pytest.raises(DomainError, match="not allowed"):
        dispatch_maintenance_tool(
            session,
            store.scope(PROPERTY_IDS),
            None,
            classify_maintenance("Routine report"),
            budget,
            "run_shell",
            {},
            at=None,
        )
    assert budget.tool_calls == 1 and budget.mutating_calls == 0


@pytest.mark.parametrize(
    "message,severity",
    [
        ("The kitchen smoke detector is beeping and I smell smoke.", "EMERGENCY"),
        ("Smoke in the kitchen has set off the smoke alarm.", "EMERGENCY"),
        ("The kitchen smoke detector has a dead battery, no smoke.", "HIGH"),
        ("The kitchen smoke detector is beeping.", "EMERGENCY"),
    ],
)
def test_smoke_equipment_mentions_do_not_hide_actual_smoke(message, severity):
    assert classify_maintenance(message)["severity"] == severity


def test_smoke_report_with_detector_mention_persists_urgent_escalation(maintenance_api):
    client, store, _ = maintenance_api
    result = report(client, "The kitchen smoke detector is beeping and I smell smoke.").json()
    assert result["triage"]["severity"] == "EMERGENCY"
    assert result["work_order_id"] is not None
    with store.session() as session:
        order = session.get(WorkOrder, result["work_order_id"])
        assert order.priority == "URGENT" and order.escalated_at is not None
        assert session.get(Journey, result["journey_id"]).state == "ESCALATED"
