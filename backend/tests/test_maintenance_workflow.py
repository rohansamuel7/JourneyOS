from datetime import timedelta

from app.models import AgentRun, AuditEvent, Journey, MaintenanceRequest, WorkOrder
from app.seed_ids import fixture_id
from sqlalchemy import func, select


def report(
    client,
    message="The kitchen sink is dripping slowly.",
    event_id="m4:report",
    resident_id=None,
    apartment_id=None,
    extra=None,
):
    body = {
        "event_id": event_id,
        "workflow": "MAINTENANCE",
        "customer": {"kind": "RESIDENT", "id": resident_id or fixture_id("resident:1")},
        "message": message,
    }
    if apartment_id is not None:
        body["apartment_id"] = apartment_id
    body.update(extra or {})
    return client.post("/api/v1/events", json=body)


def order_action(client, order_id, action, event_id=None, details=None):
    record = client.get(f"/api/v1/work-orders/{order_id}").json()
    body = {
        "event_id": event_id or "m4:" + action,
        "expected_journey_version": record["journey"]["version"],
        "expected_work_order_version": record["work_order"]["version"],
        "command": {"type": action},
    }
    if details is not None:
        body["command"]["details"] = details
    return client.post(f"/api/v1/work-orders/{order_id}/commands", json=body)


def test_routine_duplicate_and_replay_use_persisted_outcomes(maintenance_api):
    client, store, now = maintenance_api
    first = report(client)
    assert first.status_code == 201
    original = first.json()
    assert original["outcome"] == "NEW_ORDER" and original["triage"]["severity"] == "NORMAL"
    repeated = report(client)
    assert repeated.status_code == 200 and repeated.json() == original
    duplicate = report(client, event_id="m4:another-report").json()
    assert duplicate["outcome"] == "DUPLICATE_PREVENTED"
    assert duplicate["journey_id"] == original["journey_id"]
    assert duplicate["work_order_id"] == original["work_order_id"]
    assert duplicate["request_id"] != original["request_id"]
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 4
        assert session.scalar(select(func.count()).select_from(Journey)) == 7
        order = session.get(WorkOrder, original["work_order_id"])
        assert order.status == "OPEN" and order.priority == "NORMAL"
        assert session.get(Journey, original["journey_id"]).state == "WORK_ORDER_CREATED"
    # P4 excludes events exactly at end; inspect just after the new duplicate's receipt.
    now[0] += timedelta(microseconds=1)
    assert (
        client.get("/api/v1/metrics").json()["metrics"][
            "duplicate_maintenance_work_orders_prevented"
        ]["value"]
        == 3
    )
    assert report(client, message="Changed message under same event").status_code == 409


def test_emergency_sparking_commits_escalation_before_mock(maintenance_api):
    client, store, _ = maintenance_api

    class InspectingFailure:
        async def maintenance_reply(self, request):
            with store.session() as session:
                order = session.get(WorkOrder, request.work_order_id)
                assert order.priority == "URGENT" and order.escalated_at is not None
                assert session.get(Journey, order.journey_id).state == "ESCALATED"
            raise RuntimeError("synthetic provider detail must not be exposed")

    client.app.state.model_adapter = InspectingFailure()
    result = report(client, "Electrical outlet sparking in the kitchen.").json()
    assert result["triage"]["severity"] == "EMERGENCY" and result["triage"]["priority"] == "URGENT"
    assert result["run_status"] == "PARTIAL" and result["needs_review"]
    assert "emergency services" in result["reply"] and "has not contacted" in result["reply"]
    assert "provider detail" not in str(result)
    with store.session() as session:
        run = session.get(AgentRun, result["run_id"])
        assert run.error_code == "MODEL_UNAVAILABLE" and run.limits_json["mutating_calls"] == 2
        names = session.scalars(
            select(AuditEvent.tool_name).where(
                AuditEvent.run_id == run.id, AuditEvent.kind == "TOOL_EXECUTED"
            )
        ).all()
        assert names == ["find_existing_work_orders", "create_work_order", "escalate_work_order"]
    detail = client.get(f"/api/v1/work-orders/{result['work_order_id']}").json()
    assert detail["work_order"]["status"] == "OPEN" and detail["escalation_reason"]


def test_progress_resolution_feedback_and_close_are_explicit_and_atomic(maintenance_api):
    client, store, now = maintenance_api
    result = report(client).json()
    order_id = result["work_order_id"]
    assert order_action(client, order_id, "CLOSE_WORK").status_code == 409
    assert (
        order_action(
            client, order_id, "RESOLVE_WORK", "invalid:resolve", "Not started yet"
        ).status_code
        == 409
    )
    now[0] += timedelta(minutes=5)
    assert order_action(client, order_id, "START_WORK").status_code == 201
    now[0] += timedelta(minutes=15)
    details = "Synthetic operator repaired the sink seal and verified the drip stopped."
    assert order_action(client, order_id, "RESOLVE_WORK", details=details).status_code == 201
    now[0] += timedelta(microseconds=1)
    metric = client.get("/api/v1/metrics").json()["metrics"]["average_maintenance_resolution_time"]
    assert metric["denominator"] == 3 and metric["numerator"] == 8400 and metric["value"] == 0.8
    saved = client.get(f"/api/v1/work-orders/{order_id}").json()
    body = {
        "event_id": "feedback:1",
        "resident_id": fixture_id("resident:1"),
        "expected_journey_version": saved["journey"]["version"],
        "expected_work_order_version": saved["work_order"]["version"],
        "comment": "Synthetic resident confirms the repair.",
        "rating": 5,
    }
    assert client.post(f"/api/v1/work-orders/{order_id}/feedback", json=body).status_code == 201
    assert client.post(f"/api/v1/work-orders/{order_id}/feedback", json=body).status_code == 200
    assert order_action(client, order_id, "CLOSE_WORK", "valid:close").status_code == 201
    final = client.get(f"/api/v1/work-orders/{order_id}").json()
    assert final["journey"]["state"] == final["work_order"]["status"] == "CLOSED"
    assert final["resolution_details"] == details and len(final["feedback"]) == 1
    assert final["work_order"]["resolved_at"] == saved["work_order"]["resolved_at"]
    with store.session() as session:
        request = session.get(MaintenanceRequest, result["request_id"])
        assert request.interaction.message == "The kitchen sink is dripping slowly."
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(
                    AuditEvent.kind == "RESIDENT_FEEDBACK",
                    AuditEvent.journey_id == result["journey_id"],
                )
            )
            == 1
        )


def test_distinct_fixtures_and_explicit_separate_reports_do_not_merge(maintenance_api):
    client, store, _ = maintenance_api
    sink = report(client, "The kitchen sink is leaking.", "fixture:sink").json()
    ceiling = report(client, "The kitchen ceiling is leaking.", "fixture:ceiling").json()
    separate = report(client, "A separate kitchen sink leak incident.", "fixture:separate").json()
    assert len({sink["work_order_id"], ceiling["work_order_id"], separate["work_order_id"]}) == 3
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 6


def test_urgent_duplicate_preserves_in_progress_and_original_report(maintenance_api):
    client, store, _ = maintenance_api
    result = report(
        client, "The bathroom sink is still dripping, the same leak I reported earlier."
    ).json()
    assert result["outcome"] == "DUPLICATE_PREVENTED"
    assert result["work_order_id"] == fixture_id("work-order:3")
    urgent = report(
        client, "The bathroom sink is still leaking and flooding the floor.", "urgent:duplicate"
    ).json()
    assert urgent["outcome"] == "DUPLICATE_PREVENTED"
    with store.session() as session:
        journey = session.get(Journey, fixture_id("maintenance:3"))
        assert journey.state == "IN_PROGRESS" and journey.work_order.priority == "URGENT"
        assert (
            journey.first_reported_at
            < session.get(MaintenanceRequest, urgent["request_id"]).interaction.received_at
        )
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 3


def test_new_report_after_resolution_starts_new_case(maintenance_api):
    client, _, _ = maintenance_api
    first = report(client).json()
    assert order_action(client, first["work_order_id"], "START_WORK").status_code == 201
    assert (
        order_action(
            client, first["work_order_id"], "RESOLVE_WORK", details="Repair confirmed"
        ).status_code
        == 201
    )
    second = report(client, event_id="after:resolution").json()
    assert second["outcome"] == "NEW_ORDER" and second["work_order_id"] != first["work_order_id"]
