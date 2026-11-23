from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.contracts.foundation import StrictContract
from app.contracts.leasing import EventId


class EvaluationInput(StrictContract):
    event_id: EventId
    scenario: Literal["A", "B", "C", "SUITE"]
    mode: Literal["MOCK"] = "MOCK"
    comparison: Literal["WORKFLOWS", "AI_OFFLINE"] = "WORKFLOWS"

    @model_validator(mode="after")
    def comparison_requires_suite(self):
        if self.comparison == "AI_OFFLINE" and self.scenario != "SUITE":
            raise ValueError("Offline AI comparison requires the suite scenario.")
        return self


class EvaluationSummary(StrictContract):
    id: str
    event_id: str
    scenario: str
    mode: str
    status: str
    fixture_version: str
    policy_version: str
    started_at: datetime
    ended_at: datetime | None
    passed: int
    total: int
    comparison: Literal["WORKFLOWS", "AI_OFFLINE"] = "WORKFLOWS"


class EvaluationAssertion(StrictContract):
    id: str
    assertion_id: str
    passed: bool
    expected_json: dict
    actual_json: dict
    evidence_refs_json: list[str]
    error_code: str | None


class EvaluationDetail(EvaluationSummary):
    inputs: list[dict[str, str]]
    results: list[EvaluationAssertion]


class EvaluationQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    limit: int = Field(default=25, ge=1, le=100)
    offset: int = Field(default=0, ge=0)
