from datetime import timedelta
from uuid import uuid4

import pytest
from app.models import (
    AgentRun,
    AuditEvent,
    Interaction,
    Journey,
    Resident,
    WorkOrder,
)
from app.repositories.store import DataStore
from app.seed_ids import fixture_id
from conftest import ANCHOR, PROPERTY_IDS
from sqlalchemy import event, func, inspect, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from test_maintenance_workflow import order_action, report


def test_abandoned_duplicate_retains_committed_linkage_and_kpi_effect(maintenance_api):
    client, store, now = maintenance_api
    duplicate = report(client, "The bathroom sink is still dripping, the same leak.").json()
    assert duplicate["outcome"] == "DUPLICATE_PREVENTED"
    with store.session(write=True) as session:
        run = session.get(AgentRun, duplicate["run_id"])
        run.status, run.deadline_at = "RUNNING", now[0] - timedelta(seconds=1)
        item = session.get(Interaction, duplicate["interaction_id"])
        item.saved_result_json = {**duplicate, "run_status": "RUNNING"}
    before = client.get("/api/v1/metrics").json()["metrics"]
    reconciled = client.get("/api/v1/events/m4:report").json()
    assert reconciled["run_status"] == "TIMED_OUT" and reconciled["partial_effects"]
    assert reconciled["committed_effect_ids"] and reconciled["work_order_id"] == fixture_id(
        "work-order:3"
    )
    assert client.get("/api/v1/metrics").json()["metrics"] == before


def test_emergency_duplicate_raises_case_severity_without_second_escalation(maintenance_api):
    client, store, _ = maintenance_api
    first = report(client, "The bedroom air conditioning is not working.").json()
    assert first["triage"]["severity"] == "HIGH"
    second = report(
        client, "Smoke is coming from the same bedroom air conditioning.", "severity:raised"
    ).json()
    assert second["triage"]["severity"] == "EMERGENCY"
    assert second["work_order_id"] == first["work_order_id"]
    detail = client.get(f"/api/v1/work-orders/{first['work_order_id']}").json()
    assert "smoke" in detail["escalation_reason"].lower()
    with store.session() as session:
        order = session.get(WorkOrder, first["work_order_id"])
        assert order.details_json["severity"] == "EMERGENCY"
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(
                    AuditEvent.kind == "WORK_ORDER_ESCALATED",
                    AuditEvent.journey_id == first["journey_id"],
                )
            )
            == 1
        )


def test_optional_columns_preserve_m3_data_and_roll_back_together(m2_store):
    with m2_store.engine.begin() as connection:
        connection.exec_driver_sql("ALTER TABLE maintenance_requests DROP COLUMN triage_json")
        connection.exec_driver_sql("ALTER TABLE work_orders DROP COLUMN details_json")
    dataset = m2_store.dataset_id
    m2_store.close()
    store = DataStore(str(m2_store.engine.url))

    def fail(connection, cursor, statement, parameters, context, executemany):
        if statement.startswith("ALTER TABLE work_orders ADD COLUMN details_json"):
            raise RuntimeError("synthetic extension interruption")

    event.listen(store.engine, "before_cursor_execute", fail)
    try:
        with pytest.raises(RuntimeError, match="interruption"):
            store.initialize()
        assert "triage_json" not in {
            item["name"] for item in inspect(store.engine).get_columns("maintenance_requests")
        }
    finally:
        event.remove(store.engine, "before_cursor_execute", fail)
    try:
        store.initialize()
        assert store.dataset_id == dataset and not store.seed(PROPERTY_IDS)
        with store.session() as session:
            assert session.scalar(select(func.count()).select_from(WorkOrder)) == 3
            assert session.get(WorkOrder, fixture_id("work-order:3")).details_json is None
    finally:
        store.close()


def test_resolution_audit_failure_rolls_back_status_details_and_event(maintenance_api):
    client, store, _ = maintenance_api
    order_id = report(client).json()["work_order_id"]
    assert order_action(client, order_id, "START_WORK").status_code == 201

    def fail(mapper, connection, target):
        if target.kind == "RESOLVE_WORK":
            raise SQLAlchemyError("synthetic resolution audit failure")

    event.listen(AuditEvent, "before_insert", fail)
    try:
        response = order_action(
            client, order_id, "RESOLVE_WORK", details="Synthetic repair confirmed"
        )
    finally:
        event.remove(AuditEvent, "before_insert", fail)
    assert response.status_code == 503 and "audit failure" not in response.text
    with store.session() as session:
        order = session.get(WorkOrder, order_id)
        assert order.status == "IN_PROGRESS" and order.resolved_at is None
        assert not (order.details_json or {}).get("resolution_details")
        assert session.get(Journey, order.journey_id).state == "IN_PROGRESS"


def test_replay_reconciles_abandoned_maintenance_without_reexecution(maintenance_api):
    client, store, now = maintenance_api
    original = report(client).json()
    with store.session(write=True) as session:
        run = session.get(AgentRun, original["run_id"])
        run.status, run.deadline_at = "RUNNING", now[0] - timedelta(seconds=1)
        item = session.get(Interaction, original["interaction_id"])
        item.saved_result_json = {**original, "run_status": "RUNNING"}
    reconciled = report(client).json()
    assert reconciled["run_status"] == "TIMED_OUT" and reconciled["partial_effects"]
    assert reconciled["work_order_id"] == original["work_order_id"]
    assert report(client).json() == reconciled
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 4
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.kind == "MAINTENANCE_RUN_TIMED_OUT")
            )
            == 1
        )


def test_evaluation_maintenance_does_not_change_demo_metrics(maintenance_api, tmp_path):
    import asyncio

    from app.agent.model import MockModelAdapter
    from app.contracts.maintenance import MaintenanceEvent
    from app.services.maintenance_runtime import execute_maintenance

    client, _, _ = maintenance_api
    before = client.get("/api/v1/metrics").json()["metrics"]
    store = DataStore("sqlite:///" + (tmp_path / "maintenance-evaluation.sqlite3").as_posix())
    try:
        store.initialize("EVALUATION")
        store.seed(PROPERTY_IDS, ANCHOR)
        body = MaintenanceEvent.model_validate_json(
            '{"event_id":"isolated","workflow":"MAINTENANCE","customer":{"kind":"RESIDENT",'
            '"id":"'
            + fixture_id("resident:1")
            + '"},"message":"The kitchen sink is dripping slowly."}'
        )
        result, status = asyncio.run(
            execute_maintenance(
                store,
                store.scope(PROPERTY_IDS),
                body,
                adapter=MockModelAdapter(),
                clock=lambda: ANCHOR + timedelta(minutes=5),
            )
        )
        assert status == 201 and result["work_order_id"]
        assert client.get("/api/v1/metrics").json()["metrics"] == before
        assert client.get(f"/api/v1/work-orders/{result['work_order_id']}").status_code == 404
    finally:
        store.close()


def test_database_rejects_resident_without_real_apartment(m2_store):
    with pytest.raises(IntegrityError), m2_store.session(write=True) as session:
        session.add(
            Resident(
                **m2_store.scope(PROPERTY_IDS).values(PROPERTY_IDS[0]),
                id=str(uuid4()),
                apartment_id=str(uuid4()),
                display_name="Synthetic missing unit",
            )
        )


def test_legacy_and_new_fixture_keys_do_not_collide(maintenance_api):
    client, _, _ = maintenance_api
    new = report(client, "The bathroom sink is dripping slowly.", "specific:new").json()
    repeated = report(client, "The same bathroom sink is still dripping.", "specific:again").json()
    assert new["work_order_id"] != fixture_id("work-order:3")
    assert repeated["work_order_id"] == new["work_order_id"]
