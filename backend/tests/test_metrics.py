from datetime import UTC, datetime, timedelta, timezone

import pytest
from app.models import Journey, MaintenanceRequest
from app.services.errors import DomainError
from app.services.metrics import calculate_metrics
from conftest import ANCHOR, PROPERTY_IDS
from sqlalchemy import select


def metrics(store, start=None, end=None):
    with store.session() as session:
        return calculate_metrics(
            session,
            store.scope(PROPERTY_IDS),
            start=start or ANCHOR - timedelta(hours=2),
            end=end or ANCHOR,
            now=ANCHOR + timedelta(minutes=5),
        )


def test_approved_kpi_oracle(m2_store):
    result = metrics(m2_store)
    values = result.metrics
    assert values.active_journeys.value == 3
    assert values.leasing_recovery_rate.value == 50
    assert (values.leasing_recovery_rate.numerator, values.leasing_recovery_rate.denominator) == (
        1,
        2,
    )
    assert values.average_maintenance_resolution_time.value == 1.0
    assert values.average_maintenance_resolution_time.numerator == 7200
    assert values.average_maintenance_resolution_time.denominator == 2
    assert values.duplicate_maintenance_work_orders_prevented.value == 2
    assert len(values.model_dump()) == 4
    assert result.as_of == result.end == ANCHOR


def test_empty_cohorts_and_old_active_journeys(m2_store):
    result = metrics(m2_store, ANCHOR - timedelta(days=3), ANCHOR - timedelta(days=2)).metrics
    assert result.active_journeys.value == 0
    assert result.leasing_recovery_rate.value is None
    assert result.leasing_recovery_rate.denominator == 0
    assert result.average_maintenance_resolution_time.value is None
    assert result.average_maintenance_resolution_time.no_data_reason == "No resolved cases."
    assert result.duplicate_maintenance_work_orders_prevented.value == 0
    # L3 was created before the reporting window and must still count in the snapshot.
    assert metrics(m2_store).metrics.active_journeys.value == 3


def test_duplicate_window_includes_start_excludes_end(m2_store):
    start = ANCHOR - timedelta(hours=1)
    end = ANCHOR - timedelta(minutes=45)
    assert (
        metrics(m2_store, start, end).metrics.duplicate_maintenance_work_orders_prevented.value == 1
    )


def test_resolution_and_recovery_end_boundary_use_historical_state(m2_store):
    end = ANCHOR - timedelta(minutes=30)
    result = metrics(m2_store, ANCHOR - timedelta(hours=2), end).metrics
    assert result.active_journeys.value == 6
    assert result.leasing_recovery_rate.value == 0
    assert result.average_maintenance_resolution_time.value is None
    after = metrics(m2_store, ANCHOR - timedelta(hours=2), end + timedelta(microseconds=1)).metrics
    assert after.active_journeys.value == 3
    assert after.leasing_recovery_rate.value == 50
    assert after.average_maintenance_resolution_time.value == 1.0


def test_start_boundary_includes_resolutions_and_risk(m2_store):
    resolved_at = ANCHOR - timedelta(minutes=30)
    result = metrics(m2_store, resolved_at).metrics
    assert result.average_maintenance_resolution_time.denominator == 2
    assert result.leasing_recovery_rate.value is None
    risk = ANCHOR - timedelta(minutes=110)
    assert metrics(m2_store, risk).metrics.leasing_recovery_rate.denominator == 2
    assert (
        metrics(
            m2_store, risk + timedelta(microseconds=1)
        ).metrics.leasing_recovery_rate.denominator
        == 0
    )


def test_creation_at_end_is_excluded(m2_store):
    with m2_store.session() as session:
        created = session.scalar(
            select(Journey.created_at)
            .where(Journey.workflow == "LEASING")
            .order_by(Journey.created_at)
            .limit(1)
        )
    assert (
        metrics(m2_store, created - timedelta(hours=1), created).metrics.active_journeys.value == 0
    )
    assert (
        metrics(
            m2_store, created, created + timedelta(microseconds=1)
        ).metrics.active_journeys.value
        == 1
    )


@pytest.mark.parametrize(
    "start,end",
    [
        (ANCHOR, ANCHOR),
        (ANCHOR + timedelta(days=1), ANCHOR),
        (ANCHOR, ANCHOR + timedelta(hours=1)),
        (datetime(2030, 1, 15), ANCHOR),
    ],
)
def test_invalid_windows_are_rejected(m2_store, start, end):
    with pytest.raises(DomainError, match="Reporting|Use start"):
        metrics(m2_store, start, end)


@pytest.mark.parametrize(
    "end",
    [
        datetime.min.replace(tzinfo=UTC),
        datetime.min.replace(tzinfo=timezone(timedelta(hours=5))),
        datetime.max.replace(tzinfo=timezone(timedelta(hours=-5))),
    ],
)
def test_reporting_timestamp_overflow_is_rejected(m2_store, end):
    with m2_store.session() as session, pytest.raises(DomainError) as failure:
        calculate_metrics(
            session,
            m2_store.scope(PROPERTY_IDS),
            start=None,
            end=end,
            now=ANCHOR,
        )
    assert failure.value.code == "INVALID_WINDOW" and failure.value.status_code == 422


def test_offset_timestamps_normalize_to_utc(m2_store):
    end = ANCHOR.astimezone(timezone(timedelta(hours=-5)))
    assert metrics(m2_store, end=end).end == ANCHOR


def test_values_follow_persisted_changes_not_constants(m2_store):
    with m2_store.session(write=True) as session:
        duplicate = session.scalar(
            select(MaintenanceRequest)
            .where(MaintenanceRequest.outcome == "DUPLICATE_PREVENTED")
            .limit(1)
        )
        # Remove only a synthetic request's counted outcome; recomputation must change.
        duplicate.outcome, duplicate.duplicate_prevented_at = "NEEDS_REVIEW", None
    assert metrics(m2_store).metrics.duplicate_maintenance_work_orders_prevented.value == 1


def test_duplicate_events_do_not_inflate_kpis(m2_store):
    from app.models import Interaction
    from app.services.interactions import record_interaction
    from app.services.maintenance_records import link_duplicate

    before = metrics(m2_store).metrics.model_dump()
    with m2_store.session(write=True) as session:
        duplicate = session.scalar(
            select(MaintenanceRequest)
            .where(MaintenanceRequest.outcome == "DUPLICATE_PREVENTED")
            .limit(1)
        )
        original = session.get(Interaction, duplicate.interaction_id)
        replay, is_new = record_interaction(
            session,
            m2_store.scope(PROPERTY_IDS),
            event_id=original.event_id,
            customer_kind="RESIDENT",
            customer_id=original.resident_id,
            journey_id=original.journey_id,
            message=original.message,
            received_at=ANCHOR,
        )
        assert replay.id == original.id and not is_new
        link_duplicate(
            session, m2_store.scope(PROPERTY_IDS), duplicate.id, duplicate.work_order_id, at=ANCHOR
        )
    assert metrics(m2_store).metrics.model_dump() == before
