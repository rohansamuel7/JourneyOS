from typing import Literal

from pydantic import Field

from app.agent.leasing_copy import grounded_offer_message
from app.contracts.foundation import StrictContract
from app.contracts.leasing import ApiUUID
from app.models import AgentRun, Interaction, Journey
from app.services.errors import DomainError
from app.services.journeys import append_audit


class NoArguments(StrictContract):
    pass


class OfferRequest(StrictContract):
    apartment_id: ApiUUID
    concern: Literal["pricing", "bedroom", "location", "preference"]


class LeasingDecision(StrictContract):
    intent: Literal["pricing", "bedroom", "location", "preference", "confirmation", "other"]
    apartment_id: str | None
    rent_cents: int | None
    reply_text: str = Field(min_length=1, max_length=2000)
    decision_summary: str = Field(min_length=1, max_length=500)


class MaintenanceDecision(StrictContract):
    category: Literal["WATER_LEAK", "PLUMBING_OTHER", "ELECTRICAL", "HVAC", "OTHER"]
    issue_details: str = Field(min_length=1, max_length=500)
    reply_text: str = Field(min_length=1, max_length=2000)
    decision_summary: str = Field(min_length=1, max_length=500)


def save_live_trace(store, scope, initial, events, *, clock):
    with store.session(write=True) as session:
        item = scope.get(session, Interaction, initial["interaction_id"])
        run = scope.get(session, AgentRun, initial["run_id"])
        journey = scope.get(session, Journey, item.journey_id)
        for event in events:
            append_audit(
                session,
                scope,
                journey,
                item,
                kind="TOOL_EXECUTED",
                at=clock(),
                actor_kind="AGENT",
                run_id=run.id,
                tool_name=event["name"],
                sanitized_arguments_json=event.get("arguments", {}),
                result_json=event.get("result", {}),
            )


def validate_live_offer(payload, request):
    if (
        payload.apartment_id != str(request.apartment_id)
        or payload.rent_cents != request.rent_cents
    ):
        raise DomainError("MODEL_INVALID", "Offer references do not match the saved offer.")
    openings = {
        "pricing": "Thanks for sharing your pricing concern. ",
        "bedroom": "Thanks for explaining your bedroom requirements. ",
        "location": "Thanks for explaining your location preference. ",
        "preference": "Thanks for sharing your preferences. ",
    }
    if payload.intent not in openings:
        raise DomainError("MODEL_INVALID", "Offer requires a validated objection intent.")
    # Arbitrary proposed prose cannot prove factual correctness; render trusted facts instead.
    return openings[payload.intent] + grounded_offer_message(request)
