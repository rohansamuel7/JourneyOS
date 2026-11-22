"""Saved prospect facts determine eligibility; text and graph labels grant no authority."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.contracts.context import ApartmentAlternatives, ApartmentMatch
from app.contracts.records import ApartmentView
from app.models import Apartment, Prospect
from app.repositories.scope import Scope

MATCH_LIMIT = 20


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


def find_alternatives(session: Session, scope: Scope, prospect_id: str) -> dict:
    prospect = scope.get(session, Prospect, prospect_id)
    inventory = session.scalars(
        select(Apartment)
        .where(*scope.filters(Apartment, prospect.property_id))
        .order_by(Apartment.monthly_rent_cents, Apartment.id)
    ).all()
    matches, exclusions = [], {}
    for apartment in inventory:
        reasons = eligibility_reasons(prospect, apartment)
        if reasons:
            for reason in reasons:
                exclusions[reason] = exclusions.get(reason, 0) + 1
            continue
        matches.append(apartment)
    # Saved property is the MVP location boundary. Exact bedrooms and pets are hard
    # requirements, so cheaper rent ranks first and UUID breaks equal-rent ties.
    items = []
    for apartment in matches[:MATCH_LIMIT]:
        saving = prospect.budget_cents - apartment.monthly_rent_cents
        rationale = [
            "Same saved property/location.",
            f"Matches the saved {prospect.required_bedrooms}-bedroom requirement.",
            f"Listed rent is {saving} USD cents below the saved maximum budget.",
        ]
        if prospect.pets_required:
            rationale.append("Pets are allowed as required.")
        items.append(
            ApartmentMatch(
                apartment=ApartmentView.model_validate(apartment), score=saving, rationale=rationale
            )
        )
    return ApartmentAlternatives(
        items=items,
        total=len(matches),
        has_more=len(matches) > MATCH_LIMIT,
        exclusions=exclusions,
    ).model_dump(mode="json")
