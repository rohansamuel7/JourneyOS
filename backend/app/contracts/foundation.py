from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator, model_validator


class StrictContract(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class HealthResponse(StrictContract):
    status: Literal["ok"] = "ok"
    service: Literal["journeyos-api"] = "journeyos-api"
    version: Literal["0.1.0"] = "0.1.0"
    model_mode: Literal["mock", "live"] = "mock"
    live_model_enabled: StrictBool = False

    @model_validator(mode="after")
    def consistent_mode(self):
        if self.live_model_enabled != (self.model_mode == "live"):
            raise ValueError("Model mode and activation must agree.")
        return self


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
