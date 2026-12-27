from sqlalchemy import select

from app.models import Apartment, Interaction, LeasingOffer, Prospect
from app.services.apartment_matching import TAKEN, eligibility_reasons, is_accepted
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from app.services.journeys import append_audit, transition_journey
from app.services.leasing_offers import leasing_journey

TAKEN_REPLY = (
    "Another customer has already accepted the apartment in this offer, so the answer was not "
    "saved. The offer has ended. If another apartment fits, you can offer that one."
)


def execute_command(store, scope, journey_id, command, *, clock):
    received_at = clock()
    with store.session(write=True) as session:
        journey = leasing_journey(session, scope, journey_id)
        at = clock()
        interaction, is_new = record_interaction(
            session,
            scope,
            event_id=command.event_id,
            customer_kind="PROSPECT",
            customer_id=journey.prospect_id,
            journey_id=journey.id,
            event_type=command.command.type,
            received_at=received_at,
            operation_payload=command.model_dump(mode="json"),
        )
        if not is_new:
            if interaction.saved_result_json.get("run_status") == "FAILED":
                raise DomainError(
                    interaction.saved_result_json["error"], interaction.saved_result_json["reply"]
                )
            return interaction.saved_result_json, 200
        offer = scope.get(session, LeasingOffer, str(command.command.offer_id))
        if offer.journey_id != journey.id or offer.prospect_id != journey.prospect_id:
            raise DomainError(
                "SUBJECT_MISMATCH", "Offer does not belong to this prospect's journey."
            )
        if journey.version != command.expected_journey_version:
            raise DomainError("STALE_VERSION", "Journey changed; refresh before responding.")
        if offer.status != "OFFERED" or journey.state != "ALTERNATIVE_OFFERED":
            raise DomainError("INVALID_TRANSITION", "This offer cannot receive that response.")
        action = command.command.type
        if action == "ACCEPT_OFFER":
            if offer.expires_at <= at:
                raise DomainError("OFFER_EXPIRED", "Offer expired; request a new alternative.")
            # Only one write session is open at a time, so nobody can accept it in between.
            if is_accepted(session, scope, offer.apartment_id):
                raise DomainError(TAKEN, TAKEN_REPLY)
            prospect = scope.get(session, Prospect, journey.prospect_id)
            apartment = scope.get(session, Apartment, offer.apartment_id)
            if eligibility_reasons(prospect, apartment):
                raise DomainError(
                    "INELIGIBLE_APARTMENT", "Apartment no longer meets saved requirements."
                )
            if apartment.monthly_rent_cents != offer.quoted_rent_cents:
                raise DomainError(
                    "PRICE_CHANGED", "Listed rent changed; a fresh offer is required."
                )
            offer.status, offer.accepted_at = "ACCEPTED", at
            target, reply = (
                "RECOVERED",
                "Offer accepted. Your journey is recovered; no lease is signed.",
            )
        else:
            if action == "EXPIRE_OFFER" and offer.expires_at > at:
                raise DomainError("NOT_EXPIRED", "This offer is still valid.")
            if action == "REJECT_OFFER" and offer.expires_at <= at:
                raise DomainError("OFFER_EXPIRED", "Use the explicit expiry action for this offer.")
            offer.status = "EXPIRED" if action == "EXPIRE_OFFER" else "REJECTED"
            target, reply = "AT_RISK", "Offer response recorded. The journey remains at risk."
        audit = transition_journey(
            session,
            scope,
            journey.id,
            target,
            interaction,
            expected_version=command.expected_journey_version,
            at=at,
        )
        audit.actor_kind = "OPERATOR"
        recorded = append_audit(
            session,
            scope,
            journey,
            interaction,
            kind=action,
            at=at,
            actor_kind="OPERATOR",
            effect_key=f"{interaction.id}:response:{offer.id}",
            result_json={"offer_id": offer.id},
        )
        result = {
            "event_id": interaction.event_id,
            "interaction_id": interaction.id,
            "run_id": None,
            "journey_id": journey.id,
            "processing_status": "COMPLETED",
            "run_status": "SUCCEEDED",
            "needs_review": False,
            "partial_effects": False,
            "outcome": offer.status,
            "reply": reply,
            "offer_id": offer.id,
            "committed_effect_ids": [audit.id, recorded.id],
            "error": None,
        }
        interaction.saved_result_json = result
        return result, 201


def audit_rejected_command(store, scope, journey_id, command, code, *, clock):
    """Keep a denial separate from the rolled-back operation; never persist raw errors."""
    with store.session(write=True) as session:
        journey = leasing_journey(session, scope, journey_id)
        effect = f"denied:{scope.dataset_id}:{command.event_id}"
        if session.scalar(
            select(Interaction.id).where(
                Interaction.event_id == command.event_id, *scope.filters(Interaction)
            )
        ):
            return
        interaction, _ = record_interaction(
            session,
            scope,
            event_id=command.event_id,
            customer_kind="PROSPECT",
            customer_id=journey.prospect_id,
            journey_id=journey.id,
            event_type=command.command.type,
            received_at=clock(),
            operation_payload=command.model_dump(mode="json"),
        )
        interaction.processing_status = "NEEDS_REVIEW"
        interaction.saved_result_json = {
            "event_id": command.event_id,
            "interaction_id": interaction.id,
            "run_id": None,
            "journey_id": journey.id,
            "processing_status": "NEEDS_REVIEW",
            "run_status": "FAILED",
            "needs_review": True,
            "partial_effects": False,
            "outcome": "COMMAND_REJECTED",
            "reply": "This response was rejected. Review the offer before using a new event.",
            "offer_id": str(command.command.offer_id),
            "committed_effect_ids": [],
            "error": code,
        }
        append_audit(
            session,
            scope,
            journey,
            interaction,
            kind="COMMAND_REJECTED",
            at=clock(),
            actor_kind="OPERATOR",
            effect_key=effect,
            result_json={"code": code},
        )
        if code == TAKEN:
            offer_id = str(command.command.offer_id)
            effects = end_taken_offer(session, scope, journey, interaction, offer_id, at=clock())
            interaction.saved_result_json = {
                **interaction.saved_result_json,
                "reply": TAKEN_REPLY,
                "partial_effects": bool(effects),
                "committed_effect_ids": effects,
            }


def end_taken_offer(session, scope, journey, interaction, offer_id, *, at):
    """Without an open offer, the team can offer this customer something else right away."""
    offer = scope.get(session, LeasingOffer, offer_id)
    # Someone else can have ended it since the acceptance was refused.
    if offer.status != "OFFERED":
        return []
    offer.status, offer.expires_at = "EXPIRED", at
    ended = append_audit(
        session,
        scope,
        journey,
        interaction,
        kind="OFFER_SUPERSEDED",
        at=at,
        result_json={"offer_id": offer.id, "status": offer.status},
    )
    moved = transition_journey(
        session,
        scope,
        journey.id,
        "AT_RISK",
        interaction,
        expected_version=journey.version,
        at=at,
    )
    return [ended.id, moved.id]
