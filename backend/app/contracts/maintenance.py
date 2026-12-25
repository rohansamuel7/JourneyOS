from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.contracts.context import ContextEdge, ContextNode
from app.contracts.foundation import StrictContract
from app.contracts.leasing import ApiUUID, EventId, LeasingResult
from app.contracts.records import CustomerView, JourneyView, Page, RecordView, WorkOrderView


class ResidentIdentity(StrictContract):
    kind: Literal["RESIDENT"]
    id: ApiUUID


class MaintenanceEvent(StrictContract):
    event_id: EventId
    customer: ResidentIdentity
    workflow: Literal["MAINTENANCE"]
    apartment_id: ApiUUID | None = None
    message: str = Field(min_length=1, max_length=4000)

    @model_validator(mode="after")
    def validate_message(self):
        if not self.message.strip() or len(self.message.encode("utf-8")) > 16384:
            raise ValueError("Provide a bounded synthetic maintenance message.")
        return self


class MaintenanceResult(LeasingResult):
    request_id: str | None
    work_order_id: str | None
    triage: dict | None


class MaintenanceContext(StrictContract):
    resident_id: str
    journey_id: str | None
    retrieved_at: str
    roots: list[str]
    nodes: list[ContextNode]
    edges: list[ContextEdge]
    truncated: bool
    omitted_counts: dict[str, int]


class MaintenanceRequestView(RecordView):
    property_id: str
    resident_id: str
    apartment_id: str
    journey_id: str
    work_order_id: str | None
    category: str
    location: str
    urgency: str
    outcome: str
    triage: dict | None
    message: str | None
    received_at: datetime


class MaintenanceOrderView(WorkOrderView):
    version: int


class MaintenanceOrderDetail(StrictContract):
    work_order: MaintenanceOrderView
    journey: JourneyView
    resident: CustomerView
    requests: Page[MaintenanceRequestView]
    escalation_reason: str | None
    resolution_details: str | None
    feedback: list[dict]


class WorkCommand(StrictContract):
    type: Literal[
        "START_WORK", "RESOLVE_WORK", "CLOSE_WORK", "ESCALATE_WORK", "REVIEW_WORK", "UNREVIEW_WORK"
    ]
    details: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_details(self):
        if self.type in {"RESOLVE_WORK", "ESCALATE_WORK"} and not (self.details or "").strip():
            raise ValueError("Resolution or escalation requires details.")
        return self


class WorkCommandBody(StrictContract):
    event_id: EventId
    expected_journey_version: int = Field(ge=0)
    expected_work_order_version: int = Field(ge=0)
    command: WorkCommand


class FeedbackBody(StrictContract):
    event_id: EventId
    resident_id: ApiUUID
    expected_journey_version: int = Field(ge=0)
    expected_work_order_version: int = Field(ge=0)
    comment: str = Field(min_length=1, max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)

    @model_validator(mode="after")
    def nonblank(self):
        if not self.comment.strip():
            raise ValueError("Feedback must not be blank.")
        return self


class CreateWorkBody(StrictContract):
    event_id: EventId
    expected_journey_version: int = Field(ge=0)
    reason: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def nonblank(self):
        if not self.reason.strip():
            raise ValueError("Provide a manual-review reason.")
        return self
