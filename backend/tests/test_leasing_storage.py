from datetime import timedelta

import pytest
from app.models import AgentRun, AuditEvent, Interaction, Journey, LeasingOffer
from app.repositories.store import DataStore
from app.seed_ids import fixture_id
from conftest import PROPERTY_IDS
from sqlalchemy import event, func, inspect, select
from sqlalchemy.exc import SQLAlchemyError
from test_leasing_workflow import command, rejection


def test_saved_evidence_is_scoped_immutable_and_read_only(leasing_api):
    from uuid import uuid4

    from app.models import Apartment

    client, store, _ = leasing_api
    result = rejection(client).json()
    path = f"/api/v1/agent-runs/{result['run_id']}"
    before = client.get(path)
    assert before.status_code == 200
    snapshot = before.json()["evidence_json"]
    with store.session(write=True) as session:
        session.get(Apartment, fixture_id("apartment:102")).monthly_rent_cents = 171000
        audit_count = session.scalar(select(func.count()).select_from(AuditEvent))
    current = client.get(f"/api/v1/journeys/{fixture_id('leasing:3')}/context").json()
    assert current["alternatives"]["items"][0]["apartment"]["monthly_rent_cents"] == 171000
    assert client.get(path).json()["evidence_json"] == snapshot
    assert snapshot[1]["model_request"]["rent_cents"] == 170000
    assert client.get(f"/api/v1/agent-runs/{uuid4()}").status_code == 404
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(AuditEvent)) == audit_count
    history = client.get(f"/api/v1/journeys/{fixture_id('leasing:3')}/timeline").json()
    assert result["run_id"] in {item["run_id"] for item in history["events"]["items"]}


def test_failed_command_event_cannot_be_repurposed(leasing_api):
    client, _, now = leasing_api
    offer_id = rejection(client).json()["offer_id"]
    now[0] += timedelta(minutes=15)
    assert command(client, offer_id, event_id="m3:denial").status_code == 409
    changed = command(client, offer_id, "EXPIRE_OFFER", "m3:denial")
    assert changed.status_code == 409 and changed.json()["code"] == "IDEMPOTENCY_CONFLICT"


def test_existing_m2_offer_rows_survive_optional_schema_extension(m2_store):
    # This is a disposable test fixture; remove only M3 columns to reproduce M2 DDL.
    with m2_store.engine.begin() as connection:
        connection.exec_driver_sql("ALTER TABLE leasing_offers DROP COLUMN message")
        connection.exec_driver_sql("ALTER TABLE leasing_offers DROP COLUMN matching_rationale_json")
    dataset = m2_store.dataset_id
    url = str(m2_store.engine.url)
    m2_store.close()
    store = DataStore(url)

    def interrupt(connection, cursor, statement, parameters, context, executemany):
        if statement.startswith("ALTER TABLE leasing_offers ADD COLUMN matching_rationale_json"):
            raise RuntimeError("simulated optional-column extension failure")

    event.listen(store.engine, "before_cursor_execute", interrupt)
    try:
        with pytest.raises(RuntimeError, match="extension failure"):
            store.initialize()
        assert "message" not in {
            item["name"] for item in inspect(store.engine).get_columns("leasing_offers")
        }
    finally:
        event.remove(store.engine, "before_cursor_execute", interrupt)
    try:
        store.initialize()
        assert store.dataset_id == dataset and not store.seed(PROPERTY_IDS)
        with store.session() as session:
            assert session.scalar(select(func.count()).select_from(LeasingOffer)) == 2
            old_offer = session.get(LeasingOffer, fixture_id("offer:1"))
            assert old_offer.status == "ACCEPTED" and old_offer.message is None
    finally:
        store.close()


def test_offer_audit_failure_rolls_back_offer_but_preserves_prior_rejection(leasing_api):
    client, store, now = leasing_api

    def fail_delivery(mapper, connection, target):
        if target.kind == "OFFER_DELIVERED":
            raise SQLAlchemyError("synthetic storage fault; do not echo")

    event.listen(AuditEvent, "before_insert", fail_delivery)
    try:
        response = rejection(client)
    finally:
        event.remove(AuditEvent, "before_insert", fail_delivery)
    assert response.status_code == 503 and "storage fault" not in response.text
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(LeasingOffer)) == 2
        assert session.get(Journey, fixture_id("leasing:3")).state == "AT_RISK"
    assert rejection(client).status_code == 202
    now[0] += timedelta(seconds=61)
    saved = client.get("/api/v1/events/m3:pricing").json()
    assert saved["run_status"] == "TIMED_OUT" and saved["partial_effects"]
    assert saved["offer_id"] is None
    assert rejection(client).status_code == 200


def test_reconciliation_reports_committed_offer_without_reexecution(leasing_api):
    client, store, now = leasing_api
    original = rejection(client).json()
    with store.session(write=True) as session:
        run = session.get(AgentRun, original["run_id"])
        run.status = "RUNNING"
        run.ended_at = None
        run.deadline_at = now[0] - timedelta(seconds=1)
        interaction = session.get(Interaction, original["interaction_id"])
        interaction.saved_result_json = {**original, "run_status": "RUNNING"}
    saved = client.get("/api/v1/events/m3:pricing").json()
    assert saved["run_status"] == "TIMED_OUT" and saved["offer_id"] == original["offer_id"]
    assert saved["partial_effects"] and saved["committed_effect_ids"]
    assert rejection(client).json() == saved
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(LeasingOffer)) == 3
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.kind == "LEASING_RUN_TIMED_OUT")
            )
            == 1
        )
