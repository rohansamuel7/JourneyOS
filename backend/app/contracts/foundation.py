from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator


class StrictContract(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class HealthResponse(StrictContract):
    status: Literal["ok"] = "ok"
    service: Literal["journeyos-api"] = "journeyos-api"
    version: Literal["0.1.0"] = "0.1.0"
    model_mode: Literal["mock"] = "mock"
    live_model_enabled: StrictBool = False

    @field_validator("live_model_enabled")
    @classmethod
    def reject_live_mode(cls, value: bool) -> bool:
        if value:
            raise ValueError("Live execution is disabled.")
        return value


class MockModelRequest(StrictContract):
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("message")
    @classmethod
    def reject_blank_message(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A nonblank synthetic message is required.")
        return value


class MockModelResponse(StrictContract):
    intent: Literal["needs_review"]
    decision_summary: str = Field(min_length=1)
    reply_text: str = Field(min_length=1)
    evidence_refs: list[str] = Field(default_factory=list)
