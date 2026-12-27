"""Saved prospect facts determine eligibility; text and graph labels grant no authority."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.contracts.context import ApartmentAlternatives, ApartmentMatch
from app.contracts.records import ApartmentView
from app.models import Apartment, LeasingOffer, Prospect
from app.repositories.scope import Scope

MATCH_LIMIT = 20
TAKEN, DECLINED = "ACCEPTED_BY_ANOTHER_CUSTOMER", "DECLINED_BY_CUSTOMER"


def eligibility_reasons(prospect: Prospect, apartment: Apartment) -> list[str]:
    reasons = []
    if apartment.property_id != prospect.property_id:
        reasons.append("WRONG_PROPERTY")
    if apartment.id == prospect.interested_apartment_id:
        reasons.append("ORIGINAL_APARTMENT")
    if apartment.availability != "AVAILABLE":
        reasons.append("UNAVAILABLE")
    if apartment.monthly_rent_cents > prospect.budget_cents:
        reasons.append("OVER_BUDGET")
    if apartment.bedrooms != prospect.required_bedrooms:
        reasons.append("BEDROOM_MISMATCH")
    if prospect.pets_required and not apartment.pets_allowed:
        reasons.append("PETS_NOT_ALLOWED")
    return reasons


def match_rationale(prospect: Prospect, rent_cents: int) -> list[str]:
    """Saved with every offer. It names each saved need, so a changed need changes it too.

    Do not reword it. A no is compared with the text from its offer, so it would stop counting.
    """
    saving = prospect.budget_cents - rent_cents
    rationale = [
        "Same saved property/location.",
        f"Matches the saved {prospect.required_bedrooms}-bedroom requirement.",
        f"Listed rent is {saving} USD cents below the saved maximum budget.",
    ]
    if prospect.pets_required:
        rationale.append("Pets are allowed as required.")
    return rationale


def is_accepted(session: Session, scope: Scope, apartment_id: str) -> bool:
    accepted = LeasingOffer.apartment_id == apartment_id, LeasingOffer.status == "ACCEPTED"
    found = select(LeasingOffer.id).where(*accepted, *scope.filters(LeasingOffer))
    return session.scalar(found.limit(1)) is not None


def answered_offers(session: Session, scope: Scope, property_id: str) -> list[LeasingOffer]:
    return session.scalars(
        select(LeasingOffer).where(
            LeasingOffer.status.in_(("ACCEPTED", "REJECTED")),
            *scope.filters(LeasingOffer, property_id),
        )
    ).all()


def answer_reasons(
    prospect: Prospect, apartment: Apartment, answered: list[LeasingOffer]
) -> list[str]:
    """What earlier answers mean for an apartment that would fit otherwise."""
    offers = [offer for offer in answered if offer.apartment_id == apartment.id]
    reasons = []
    if any(offer.status == "ACCEPTED" and offer.prospect_id != prospect.id for offer in offers):
        reasons.append(TAKEN)
    # A no stands until the rent drops or a need changes. The oldest offers were saved without a
    # rationale, so for them only a lower rent counts.
    if any(
        offer.status == "REJECTED"
        and offer.prospect_id == prospect.id
        and offer.quoted_rent_cents <= apartment.monthly_rent_cents
        and offer.matching_rationale_json
        in (None, match_rationale(prospect, offer.quoted_rent_cents))
        for offer in offers
    ):
        reasons.append(DECLINED)
    return reasons


def find_alternatives(session: Session, scope: Scope, prospect_id: str) -> dict:
    prospect = scope.get(session, Prospect, prospect_id)
    inventory = session.scalars(
        select(Apartment)
        .where(*scope.filters(Apartment, prospect.property_id))
        .order_by(Apartment.monthly_rent_cents, Apartment.id)
    ).all()
    answered = answered_offers(session, scope, prospect.property_id)
    matches, exclusions = [], {}
    for apartment in inventory:
        reasons = eligibility_reasons(prospect, apartment) or answer_reasons(
            prospect, apartment, answered
        )
        if reasons:
            for reason in reasons:
                exclusions[reason] = exclusions.get(reason, 0) + 1
            continue
        matches.append(apartment)
    # Saved property is the MVP location boundary. Exact bedrooms and pets are hard
    # requirements, so cheaper rent ranks first and UUID breaks equal-rent ties.
    items = []
    for apartment in matches[:MATCH_LIMIT]:
        rent = apartment.monthly_rent_cents
        items.append(
            ApartmentMatch(
                apartment=ApartmentView.model_validate(apartment),
                score=prospect.budget_cents - rent,
                rationale=match_rationale(prospect, rent),
            )
        )
    return ApartmentAlternatives(
        items=items,
        total=len(matches),
        has_more=len(matches) > MATCH_LIMIT,
        exclusions=exclusions,
    ).model_dump(mode="json")
