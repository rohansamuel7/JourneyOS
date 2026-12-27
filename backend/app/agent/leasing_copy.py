from uuid import UUID

from pydantic import Field

from app.contracts.foundation import StrictContract


class LeasingCopyRequest(StrictContract):
    prospect_name: str = Field(max_length=100)
    apartment_id: UUID
    unit_label: str = Field(max_length=20)
    rent_cents: int = Field(ge=0)
    bedrooms: int = Field(ge=0)
    pets_allowed: bool


class LeasingCopyResponse(StrictContract):
    apartment_id: UUID
    rent_cents: int = Field(ge=0)
    message: str = Field(min_length=1, max_length=2000)


NO_MATCH_REPLY = (
    "No other available apartment meets this customer's saved needs. No offer was created."
)


def grounded_offer_message(request: LeasingCopyRequest) -> str:
    dollars = f"${request.rent_cents / 100:,.2f}"
    bedrooms = "1 bedroom" if request.bedrooms == 1 else f"{request.bedrooms} bedrooms"
    pets = " Pets are welcome." if request.pets_allowed else ""
    return (
        f"Hello {request.prospect_name}, apartment {request.unit_label} offers "
        f"{bedrooms} at a listed monthly rent of {dollars}, "
        f"within your saved budget.{pets} This offer is valid for 15 minutes "
        "and does not reserve the apartment. Please confirm explicitly to accept."
    )
