from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

import pytest
from app.models import Apartment, AuditEvent, Interaction, Journey, Property, WorkOrder
from app.repositories.store import DataStore, StoreInfo
from app.seed_ids import fixture_id
from app.services.cases import persist_maintenance_case
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from app.services.journeys import create_journey, transition_journey
from conftest import ANCHOR, PROPERTY_IDS
from sqlalchemy import event, func, inspect, select
from sqlalchemy.exc import IntegrityError, StatementError


def incoming(session, store, event_id="test:new", *, prospect=True):
    return record_interaction(
        session,
        store.scope(PROPERTY_IDS),
        event_id=event_id,
        customer_kind="PROSPECT" if prospect else "RESIDENT",
        customer_id=fixture_id("prospect:3" if prospect else "resident:1"),
        journey_id=None,
        message="Synthetic review fixture",
        received_at=ANCHOR,
    )[0]


def test_seed_restart_persists_and_never_duplicates(m2_store):
    url = str(m2_store.engine.url)
    dataset_id = m2_store.dataset_id
    m2_store.close()
    reopened = DataStore(url)
    try:
        reopened.initialize()
        assert reopened.dataset_id == dataset_id
        assert not reopened.seed(PROPERTY_IDS, ANCHOR + timedelta(days=1))
        with reopened.session() as session:
            assert session.scalar(select(func.count()).select_from(Journey)) == 6
            assert session.get(StoreInfo, 1).seeded_at == ANCHOR
    finally:
        reopened.close()


def test_relationships_and_utc_round_trip(m2_store):
    with m2_store.session() as session:
        journey = session.get(Journey, fixture_id("maintenance:3"))
        assert journey.resident.apartment.property.name == "Juniper Court (synthetic)"
        assert len(journey.work_order.requests) == 3
        assert journey.work_order.journey.id == journey.id
        assert journey.created_at.tzinfo is not None
        assert len(journey.audit_events) == 6


def test_database_rejects_cross_property_and_negative_money(m2_store):
    other_id = str(uuid4())
    with m2_store.session(write=True) as session:
        session.add(
            Property(
                id=other_id,
                dataset_id=m2_store.dataset_id,
                dataset_kind="DEMO",
                name="Other synthetic property",
            )
        )
    with pytest.raises(IntegrityError), m2_store.session(write=True) as session:
        session.add(
            Apartment(
                id=str(uuid4()),
                property_id=other_id,
                dataset_id="another-dataset",
                dataset_kind="DEMO",
                unit_label="X",
                monthly_rent_cents=1,
                bedrooms=1,
            )
        )
    with pytest.raises(IntegrityError), m2_store.session(write=True) as session:
        session.add(
            Apartment(
                **m2_store.scope(PROPERTY_IDS).values(PROPERTY_IDS[0]),
                unit_label="invalid",
                monthly_rent_cents=-1,
                bedrooms=1,
            )
        )


def test_interaction_payload_conflict_and_invalid_transition(m2_store):
    with m2_store.session(write=True) as session:
        original = incoming(session, m2_store)
    with (
        pytest.raises(DomainError, match="different payload"),
        m2_store.session(write=True) as session,
    ):
        record_interaction(
            session,
            m2_store.scope(PROPERTY_IDS),
            event_id=original.event_id,
            customer_kind="PROSPECT",
            customer_id=original.prospect_id,
            journey_id=None,
            message="A different synthetic payload",
        )
    with pytest.raises(DomainError, match="not allowed"), m2_store.session(write=True) as session:
        item = incoming(session, m2_store, "test:invalid-state")
        journey = create_journey(session, m2_store.scope(PROPERTY_IDS), item, "LEASING")
        transition_journey(
            session,
            m2_store.scope(PROPERTY_IDS),
            journey.id,
            "RECOVERED",
            item,
            expected_version=journey.version,
            at=ANCHOR,
        )


def test_transition_replay_stale_version_and_atomic_audit(m2_store):
    with m2_store.session(write=True) as session:
        item = incoming(session, m2_store)
        journey = create_journey(session, m2_store.scope(PROPERTY_IDS), item, "LEASING")
        audit = transition_journey(
            session,
            m2_store.scope(PROPERTY_IDS),
            journey.id,
            "ACTIVE",
            item,
            expected_version=0,
            at=ANCHOR,
        )
        repeated = transition_journey(
            session,
            m2_store.scope(PROPERTY_IDS),
            journey.id,
            "ACTIVE",
            item,
            expected_version=0,
            at=ANCHOR,
        )
        assert repeated.id == audit.id and journey.version == 1
    with (
        pytest.raises(DomainError, match="another operation"),
        m2_store.session(write=True) as session,
    ):
        transition_journey(
            session,
            m2_store.scope(PROPERTY_IDS),
            journey.id,
            "AT_RISK",
            session.get(Interaction, item.id),
            expected_version=0,
            at=ANCHOR,
        )
    with m2_store.session() as session:
        assert session.get(Journey, journey.id).state == "ACTIVE"
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.journey_id == journey.id)
            )
            == 2
        )


def test_failed_audit_rolls_back_business_rows(m2_store):
    def fail_audit(*args):
        raise RuntimeError("simulated audit failure")

    event.listen(AuditEvent, "before_insert", fail_audit)
    try:
        with (
            pytest.raises(RuntimeError, match="audit failure"),
            m2_store.session(write=True) as session,
        ):
            item = incoming(session, m2_store, "test:rollback")
            create_journey(session, m2_store.scope(PROPERTY_IDS), item, "LEASING")
    finally:
        event.remove(AuditEvent, "before_insert", fail_audit)
    with m2_store.session() as session:
        assert session.scalar(select(func.count()).select_from(Journey)) == 6
        assert (
            session.scalar(select(Interaction).where(Interaction.event_id == "test:rollback"))
            is None
        )


def test_simultaneous_reports_share_one_canonical_case(m2_store):
    barrier = Barrier(2)

    def report(number):
        barrier.wait(timeout=5)
        with m2_store.session(write=True) as session:
            item = incoming(session, m2_store, f"test:race:{number}", prospect=False)
            order = persist_maintenance_case(
                session,
                m2_store.scope(PROPERTY_IDS),
                item,
                category="ELECTRICAL",
                location="KITCHEN",
            )
            return order.id

    with ThreadPoolExecutor(max_workers=2) as pool:
        ids = list(pool.map(report, [1, 2]))
    assert ids[0] == ids[1]
    with m2_store.session() as session:
        assert session.scalar(select(func.count()).select_from(WorkOrder)) == 4
        assert session.scalar(select(func.count()).select_from(Journey)) == 7
        order = session.get(WorkOrder, ids[0])
        assert len(order.requests) == 2


def test_unknown_classification_requires_review_without_work_order(m2_store):
    with m2_store.session(write=True) as session:
        item = incoming(session, m2_store, prospect=False)
        assert (
            persist_maintenance_case(
                session, m2_store.scope(PROPERTY_IDS), item, category="OTHER", location="UNKNOWN"
            )
            is None
        )
        assert session.get(Journey, item.journey_id).state == "TRIAGED"


def test_naive_database_timestamp_is_rejected(m2_store):
    with pytest.raises(StatementError), m2_store.session(write=True) as session:
        item = incoming(session, m2_store)
        item.received_at = ANCHOR.replace(tzinfo=None)


def test_work_order_version_changes_once_and_stale_command_is_atomic(m2_store):
    scope = m2_store.scope(PROPERTY_IDS)
    journey_id = fixture_id("maintenance:3")
    with m2_store.session(write=True) as session:
        journey = session.get(Journey, journey_id)
        before_version = journey.work_order.version
        item, _ = record_interaction(
            session,
            scope,
            event_id="test:resolve",
            customer_kind="RESIDENT",
            customer_id=journey.resident_id,
            journey_id=journey.id,
            event_type="RESOLVE_WORK",
            message="Synthetic operator confirms repair",
            received_at=ANCHOR,
        )
        transition_journey(
            session,
            scope,
            journey.id,
            "RESOLVED",
            item,
            expected_version=journey.version,
            at=ANCHOR,
        )
        assert journey.work_order.version == before_version + 1
        committed_version = journey.work_order.version
    with (
        pytest.raises(DomainError, match="another operation"),
        m2_store.session(write=True) as session,
    ):
        journey = session.get(Journey, journey_id)
        item, _ = record_interaction(
            session,
            scope,
            event_id="test:stale-close",
            customer_kind="RESIDENT",
            customer_id=journey.resident_id,
            journey_id=journey.id,
            event_type="CLOSE_WORK",
            message="Synthetic stale command",
            received_at=ANCHOR,
        )
        transition_journey(
            session, scope, journey.id, "CLOSED", item, expected_version=0, at=ANCHOR
        )
    with m2_store.session() as session:
        journey = session.get(Journey, journey_id)
        assert journey.state == journey.work_order.status == "RESOLVED"
        assert journey.work_order.version == committed_version


def test_evaluation_file_cannot_be_opened_as_demo(tmp_path):
    store = DataStore("sqlite:///" + (tmp_path / "evaluation.sqlite3").as_posix())
    store.initialize("EVALUATION")
    store.close()
    try:
        with pytest.raises(ValueError, match="dataset kind"):
            store.initialize("DEMO")
    finally:
        store.close()


def test_initialization_failure_rolls_back_schema_and_allows_clean_restart(tmp_path):
    store = DataStore("sqlite:///" + (tmp_path / "interrupted.sqlite3").as_posix())

    def interrupt_identity(connection, cursor, statement, parameters, context, executemany):
        if statement.startswith("INSERT INTO store_info"):
            raise RuntimeError("simulated startup interruption")

    event.listen(store.engine, "before_cursor_execute", interrupt_identity)
    try:
        with pytest.raises(RuntimeError, match="startup interruption"):
            store.initialize()
        assert inspect(store.engine).get_table_names() == []
    finally:
        event.remove(store.engine, "before_cursor_execute", interrupt_identity)
    try:
        store.initialize()
        with store.session() as session:
            assert session.get(StoreInfo, 1).dataset_kind == "DEMO"
    finally:
        store.close()
