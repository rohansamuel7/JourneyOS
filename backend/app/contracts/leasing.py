from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, field_validator

from app.contracts.foundation import StrictContract
from app.contracts.records import RecordView

EventId = Annotated[str, Field(min_length=1, max_length=100, pattern=r"^\S+$")]
ApiUUID = Annotated[UUID, Field(strict=False)]


class ProspectIdentity(StrictContract):
    kind: Literal["PROSPECT"]
    id: ApiUUID


class LeasingEvent(StrictContract):
    event_id: EventId
    customer: ProspectIdentity
    workflow: Literal["LEASING"]
    journey_id: ApiUUID
    # The version on screen, so a page that is out of date cannot replace a newer offer.
    expected_journey_version: int | None = Field(default=None, ge=0)
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("message")
    @classmethod
    def nonblank_message(cls, value):
        if not value.strip() or len(value.encode("utf-8")) > 16384:
            raise ValueError("Provide a bounded, nonblank synthetic message.")
        return value


class CreateOffer(StrictContract):
    event_id: EventId
    apartment_id: ApiUUID
    expected_journey_version: int = Field(ge=0)


class OfferCommand(StrictContract):
    type: Literal["ACCEPT_OFFER", "REJECT_OFFER", "EXPIRE_OFFER"]
    offer_id: ApiUUID


class LeasingCommand(StrictContract):
    event_id: EventId
    expected_journey_version: int = Field(ge=0)
    command: OfferCommand


class LeasingOfferView(RecordView):
    journey_id: str
    prospect_id: str
    apartment_id: str
    status: str
    effective_status: str
    quoted_rent_cents: int
    message: str | None
    matching_rationale: list[str]
    created_at: datetime
    expires_at: datetime
    accepted_at: datetime | None


class LeasingResult(StrictContract):
    event_id: str
    interaction_id: str
    run_id: str | None
    journey_id: str
    processing_status: str
    run_status: str
    needs_review: bool
    partial_effects: bool
    outcome: str
    reply: str
    offer_id: str | None
    committed_effect_ids: list[str]
    error: str | None
