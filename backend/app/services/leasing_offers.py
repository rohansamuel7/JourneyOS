from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import select

from app.agent.leasing_copy import LeasingCopyRequest, grounded_offer_message
from app.contracts.leasing import LeasingOfferView
from app.models import Apartment, Journey, LeasingOffer, Prospect
from app.repositories.scope import Scope
from app.services.apartment_matching import eligibility_reasons, find_alternatives, is_accepted
from app.services.errors import DomainError
from app.services.journeys import append_audit, transition_journey


def leasing_journey(session, scope: Scope, journey_id: str) -> Journey:
    journey = scope.get(session, Journey, journey_id)
    if journey.workflow != "LEASING":
        raise DomainError("WORKFLOW_MISMATCH", "This operation requires a leasing journey.")
    return journey


def copy_request(prospect: Prospect, apartment: Apartment) -> LeasingCopyRequest:
    return LeasingCopyRequest(
        prospect_name=prospect.display_name,
        apartment_id=UUID(apartment.id),
        unit_label=apartment.unit_label,
        rent_cents=apartment.monthly_rent_cents,
        bedrooms=apartment.bedrooms,
        pets_allowed=apartment.pets_allowed,
    )


def offer_view(offer: LeasingOffer, now: datetime) -> LeasingOfferView:
    effective = "EXPIRED" if offer.status == "OFFERED" and offer.expires_at <= now else offer.status
    return LeasingOfferView(
        id=offer.id,
        journey_id=offer.journey_id,
        prospect_id=offer.prospect_id,
        apartment_id=offer.apartment_id,
        status=offer.status,
        effective_status=effective,
        quoted_rent_cents=offer.quoted_rent_cents,
        message=offer.message,
        matching_rationale=offer.matching_rationale_json or [],
        created_at=offer.created_at,
        expires_at=offer.expires_at,
        accepted_at=offer.accepted_at,
    )


def create_offer(
    session,
    scope,
    interaction,
    run,
    *,
    request,
    expected_version,
    apartment_version,
    prospect_version,
    rationale,
    message,
    at,
):
    journey = leasing_journey(session, scope, interaction.journey_id)
    prospect = scope.get(session, Prospect, journey.prospect_id)
    apartment = scope.get(session, Apartment, str(request.apartment_id))
    if journey.state != "AT_RISK" or journey.version != expected_version:
        raise DomainError("STALE_VERSION", "Journey changed; refresh before creating an offer.")
    if eligibility_reasons(prospect, apartment):
        raise DomainError("INELIGIBLE_APARTMENT", "Apartment no longer meets saved requirements.")
    if (
        apartment.version != apartment_version
        or prospect.version != prospect_version
        or copy_request(prospect, apartment) != request
    ):
        raise DomainError(
            "STALE_INVENTORY", "Inventory or preferences changed; request a fresh offer."
        )
    eligible = find_alternatives(session, scope, prospect.id)
    if apartment.id not in {item["apartment"]["id"] for item in eligible["items"]}:
        raise DomainError(
            "INVALID_SELECTION", "Choose an apartment from the eligible alternatives."
        )
    if session.scalar(
        select(LeasingOffer.id).where(
            LeasingOffer.journey_id == journey.id,
            LeasingOffer.status == "OFFERED",
            *scope.filters(LeasingOffer),
        )
    ):
        raise DomainError(
            "ACTIVE_OFFER", "Reject or expire the existing offer before creating another."
        )
    # M3's mock produces a constrained grounded message; arbitrary prose fails closed.
    if message != grounded_offer_message(request):
        raise DomainError("INVALID_COPY", "Offer wording could not be verified.")
    offer = LeasingOffer(
        **scope.values(journey.property_id),
        journey_id=journey.id,
        prospect_id=prospect.id,
        apartment_id=apartment.id,
        source_interaction_id=interaction.id,
        quoted_rent_cents=apartment.monthly_rent_cents,
        status="OFFERED",
        created_at=at,
        expires_at=at + timedelta(minutes=15),
        message=message,
        matching_rationale_json=rationale,
    )
    session.add(offer)
    session.flush()
    state_event = transition_journey(
        session,
        scope,
        journey.id,
        "ALTERNATIVE_OFFERED",
        interaction,
        expected_version=expected_version,
        at=at,
    )
    state_event.run_id = run.id
    append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="OFFER_DELIVERED",
        at=at,
        run_id=run.id,
        effect_key=f"{interaction.id}:offer:{journey.id}",
        result_json={"offer_id": offer.id, "delivery": "LOCAL_UI_ONLY", "rationale": rationale},
    )
    return offer


def unanswered_offer(session, scope, journey_id):
    """The customer's last offer, if they have not answered it. Its 15 minutes can be over."""
    offer = session.scalar(
        select(LeasingOffer)
        .where(LeasingOffer.journey_id == journey_id, *scope.filters(LeasingOffer))
        .order_by(LeasingOffer.status != "OFFERED", LeasingOffer.created_at.desc())
        .limit(1)
    )
    if offer is None or offer.status in {"ACCEPTED", "REJECTED"}:
        return None
    # They can also have said yes, when somebody else had already accepted the apartment.
    if offer.status == "EXPIRED" and is_accepted(session, scope, offer.apartment_id):
        return None
    return offer


def record_rejection(session, scope, journey, interaction, at):
    if journey.state in {"RECOVERED", "LOST"}:
        raise DomainError("TERMINAL_JOURNEY", "This case has already ended.")
    # A concern is a no to their last offer, also when it comes after the 15 minutes.
    offer = unanswered_offer(session, scope, journey.id)
    if offer:
        offer.status = "REJECTED"
        append_audit(
            session,
            scope,
            journey,
            interaction,
            kind="OFFER_SUPERSEDED",
            at=at,
            result_json={"offer_id": offer.id, "status": offer.status},
        )
    if journey.state == "NEW":
        transition_journey(
            session,
            scope,
            journey.id,
            "ACTIVE",
            interaction,
            expected_version=journey.version,
            at=at,
        )
    if journey.state in {"ACTIVE", "ALTERNATIVE_OFFERED"}:
        transition_journey(
            session,
            scope,
            journey.id,
            "AT_RISK",
            interaction,
            expected_version=journey.version,
            at=at,
        )
    append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="REJECTION_RECEIVED",
        at=at,
        result_json={"policy": "Saved preferences retained; message cannot grant authority."},
    )
