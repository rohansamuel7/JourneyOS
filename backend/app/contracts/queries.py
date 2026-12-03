from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class PageQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    property_id: UUID | None = None
    limit: int = Field(default=25, ge=1, le=100)
    offset: int = Field(default=0, ge=0, le=2**63 - 1)


class CustomerQuery(PageQuery):
    kind: Literal["PROSPECT", "RESIDENT"] = "PROSPECT"


class JourneyQuery(PageQuery):
    workflow: Literal["LEASING", "MAINTENANCE"] | None = None
    state: (
        Literal[
            "NEW",
            "ACTIVE",
            "AT_RISK",
            "ALTERNATIVE_OFFERED",
            "RECOVERED",
            "LOST",
            "REPORTED",
            "TRIAGED",
            "WORK_ORDER_CREATED",
            "ESCALATED",
            "IN_PROGRESS",
            "RESOLVED",
            "CLOSED",
        ]
        | None
    ) = None


class WorkOrderQuery(PageQuery):
    status: Literal["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] | None = None
    priority: Literal["NORMAL", "URGENT"] | None = None
    escalated: bool | None = None


class MetricsQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    property_id: UUID | None = None
    start: datetime | None = None
    end: datetime | None = None
