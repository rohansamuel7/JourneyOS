from datetime import datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict


class RecordView(BaseModel):
    model_config = ConfigDict(from_attributes=True, strict=True, extra="forbid")
    id: str


class PropertyView(RecordView):
    name: str


class ApartmentView(RecordView):
    property_id: str
    unit_label: str
    monthly_rent_cents: int
    bedrooms: int
    pets_allowed: bool
    availability: str
    version: int


class CustomerView(RecordView):
    property_id: str
    kind: Literal["PROSPECT", "RESIDENT"]
    display_name: str
    apartment_id: str | None = None
    budget_cents: int | None = None
    required_bedrooms: int | None = None
    pets_required: bool | None = None


class JourneyView(RecordView):
    property_id: str
    workflow: Literal["LEASING", "MAINTENANCE"]
    state: str
    prospect_id: str | None
    resident_id: str | None
    apartment_id: str | None
    version: int
    created_at: datetime
    first_at_risk_at: datetime | None
    first_reported_at: datetime | None
    recovered_at: datetime | None
    resolved_at: datetime | None
    closed_at: datetime | None


class InteractionView(RecordView):
    journey_id: str | None
    event_id: str
    event_type: str
    message: str | None
    received_at: datetime
    processing_status: str


class AuditView(RecordView):
    run_id: str | None
    sequence: int
    kind: str
    actor_kind: str
    from_state: str | None
    to_state: str | None
    occurred_at: datetime
    result_json: dict


class AgentRunView(RecordView):
    interaction_id: str
    status: str
    started_at: datetime
    ended_at: datetime | None
    needs_review: bool
    partial_effects: bool
    evidence_json: list
    decision_summary_json: dict
    reply_text: str | None
    limits_json: dict
    usage_json: dict
    error_code: str | None


class OfferView(RecordView):
    apartment_id: str
    quoted_rent_cents: int
    status: str
    created_at: datetime
    expires_at: datetime
    accepted_at: datetime | None


class WorkOrderView(RecordView):
    journey_id: str
    apartment_id: str
    category: str
    location: str
    status: str
    priority: str
    created_at: datetime
    escalated_at: datetime | None
    reviewed_at: datetime | None
    resolved_at: datetime | None
    closed_at: datetime | None


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int
    has_more: bool


class JourneyDetail(BaseModel):
    journey: JourneyView
    subject: CustomerView
    offers: list[OfferView]
    offers_truncated: bool
    work_order: WorkOrderView | None


class TimelineView(BaseModel):
    interactions: Page[InteractionView]
    events: Page[AuditView]
