from datetime import datetime

from app.contracts.foundation import StrictContract


class MetricValue(StrictContract):
    value: int | float | None
    unit: str
    numerator: int | float
    denominator: int | None = None
    applicable_states: list[str]
    no_data_reason: str | None = None


class MetricSet(StrictContract):
    active_journeys: MetricValue
    leasing_recovery_rate: MetricValue
    average_maintenance_resolution_time: MetricValue
    duplicate_maintenance_work_orders_prevented: MetricValue


class MetricScope(StrictContract):
    dataset_kind: str
    property_ids: list[str]


class MetricsResponse(StrictContract):
    scope: MetricScope
    start: datetime
    end: datetime
    as_of: datetime
    computed_at: datetime
    metrics: MetricSet
