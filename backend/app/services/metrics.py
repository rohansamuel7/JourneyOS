from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.contracts.metrics import MetricScope, MetricSet, MetricsResponse, MetricValue
from app.models import AuditEvent, Journey, MaintenanceRequest, WorkOrder
from app.models.journeys import ACTIVE_STATES, LEASING_STATES
from app.repositories.scope import Scope
from app.services.errors import DomainError


def reporting_window(start: datetime | None, end: datetime | None, now: datetime):
    def utc(value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise DomainError(
                "INVALID_WINDOW", "Reporting timestamps must include a timezone.", 422
            )
        return value.astimezone(UTC)

    try:
        now = utc(now)
        end = utc(end) if end else now
        start = utc(start) if start else end - timedelta(days=1)
    except OverflowError:
        raise DomainError(
            "INVALID_WINDOW", "Reporting window exceeds the supported timestamp range.", 422
        ) from None
    if start >= end or end > now:
        raise DomainError("INVALID_WINDOW", "Use start < end and a nonfuture end.", 422)
    return start, end, now


def calculate_metrics(
    session: Session,
    scope: Scope,
    *,
    start: datetime | None,
    end: datetime | None,
    now: datetime,
    property_id: str | None = None,
) -> MetricsResponse:
    if scope.dataset_kind != "DEMO":
        raise DomainError(
            "NON_DEMO_DATASET", "Dashboard metrics require the normal demo store.", 403
        )
    start, end, now = reporting_window(start, end, now)
    filters = scope.filters(Journey, property_id)
    latest = (
        select(AuditEvent.journey_id, func.max(AuditEvent.sequence).label("sequence"))
        .where(
            AuditEvent.kind == "STATE_TRANSITION",
            AuditEvent.occurred_at < end,
            *scope.filters(AuditEvent, property_id),
        )
        .group_by(AuditEvent.journey_id)
        .subquery()
    )
    snapshot = (
        select(AuditEvent.journey_id, AuditEvent.to_state.label("state"))
        .join(
            latest,
            and_(
                AuditEvent.journey_id == latest.c.journey_id,
                AuditEvent.sequence == latest.c.sequence,
            ),
        )
        .subquery()
    )
    joined = Journey.__table__.join(snapshot, snapshot.c.journey_id == Journey.id)

    active = session.scalar(
        select(func.count())
        .select_from(joined)
        .where(*filters, Journey.created_at < end, snapshot.c.state.in_(ACTIVE_STATES))
    )
    cohort = (
        *filters,
        Journey.workflow == "LEASING",
        Journey.created_at < end,
        Journey.first_at_risk_at >= start,
        Journey.first_at_risk_at < end,
    )
    denominator = session.scalar(select(func.count()).select_from(Journey).where(*cohort))
    recovered = session.scalar(
        select(func.count())
        .select_from(joined)
        .where(*cohort, snapshot.c.state == "RECOVERED", Journey.recovered_at < end)
    )
    resolved = session.execute(
        select(Journey.first_reported_at, Journey.resolved_at)
        .select_from(joined)
        .where(
            *filters,
            Journey.workflow == "MAINTENANCE",
            Journey.created_at < end,
            Journey.resolved_at >= start,
            Journey.resolved_at < end,
            snapshot.c.state.in_(("RESOLVED", "CLOSED")),
        )
    ).all()
    seconds = sum((finished - reported).total_seconds() for reported, finished in resolved)
    if seconds < 0:
        raise DomainError("INVALID_DATA", "A persisted resolution duration is invalid.", 503)
    duplicate_count = session.scalar(
        select(func.count(MaintenanceRequest.id))
        .join(WorkOrder, MaintenanceRequest.work_order_id == WorkOrder.id)
        .where(
            *scope.filters(MaintenanceRequest, property_id),
            MaintenanceRequest.outcome == "DUPLICATE_PREVENTED",
            MaintenanceRequest.duplicate_prevented_at >= start,
            MaintenanceRequest.duplicate_prevented_at < end,
            WorkOrder.original_request_id != MaintenanceRequest.id,
            WorkOrder.created_at <= MaintenanceRequest.duplicate_prevented_at,
        )
    )
    return MetricsResponse(
        scope=MetricScope(
            dataset_kind="DEMO",
            property_ids=list((property_id,) if property_id else scope.property_ids),
        ),
        start=start,
        end=end,
        as_of=end,
        computed_at=now,
        metrics=MetricSet(
            active_journeys=MetricValue(
                value=active,
                unit="journeys",
                numerator=active,
                applicable_states=list(ACTIVE_STATES),
            ),
            leasing_recovery_rate=MetricValue(
                value=100 * recovered / denominator if denominator else None,
                unit="percent",
                numerator=recovered,
                denominator=denominator,
                applicable_states=list(LEASING_STATES),
                no_data_reason=None if denominator else "No at-risk journeys.",
            ),
            average_maintenance_resolution_time=MetricValue(
                value=round(seconds / len(resolved) / 3600, 1) if resolved else None,
                unit="hours",
                numerator=seconds,
                denominator=len(resolved),
                applicable_states=["RESOLVED", "CLOSED"],
                no_data_reason=None if resolved else "No resolved cases.",
            ),
            duplicate_maintenance_work_orders_prevented=MetricValue(
                value=duplicate_count,
                unit="requests",
                numerator=duplicate_count,
                applicable_states=["DUPLICATE_PREVENTED"],
            ),
        ),
    )
