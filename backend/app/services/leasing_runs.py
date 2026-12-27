import re
from datetime import timedelta

from sqlalchemy import select

from app.models import AgentRun, Apartment, AuditEvent, Interaction, Journey, Prospect
from app.services.apartment_matching import (
    DECLINED,
    TAKEN,
    answer_reasons,
    answered_offers,
    eligibility_reasons,
)
from app.services.errors import DomainError
from app.services.interactions import record_interaction
from app.services.journeys import append_audit
from app.services.leasing_offers import leasing_journey, record_rejection
from app.services.message_parts import small_letters

# A concern counts as a no to the last offer, so a plain question must not look like one. The words
# in the last line only count outside of a question such as "Does the rent include water?".
CONCERN = (
    r"expensive|cheaper|bigger|\blower\b|n[o']?t afford|prefer|different"
    r"|\btoo (?:far|small|big|high|much)\b"
    r"|(?:budget|pric(?:e|ing)|\brent|bedroom|location)[^?]*?(?:[,.!;\n]|$)"
)
# A clear no counts like a concern. "I don't want to wait" and "I don't want it to expire" are none.
CLEAR_NO = (
    r"^\W*no(?:pe)?\W*$|\bno,? thank|\bsaid no\b|\bdeclin|\bnot interested"
    r"|n[o']?t want (?:it|this|that|the)\b(?!(?: \w+)? to\b)"
)
YES = r"\b(?:accept(?:ed|ing|ance|s)?|take\s+it|yes|i'm\s+interested|works\s+for\s+(?:me|us))\b"
CHOICE_REFUSED = {
    TAKEN: "Another customer has already accepted the apartment you chose. "
    "If another one fits, you can offer that.",
    DECLINED: "This customer has already declined the apartment you chose. "
    "It can be offered again once its rent drops or their needs change.",
}


def claim_run(
    store,
    scope,
    *,
    event_id,
    journey_id,
    prospect_id,
    message,
    operation,
    expected_version,
    budget,
    at,
    clock,
    live=False,
):
    with store.session(write=True, remaining_seconds=budget.remaining()) as session:
        journey = leasing_journey(session, scope, journey_id)
        if prospect_id != journey.prospect_id:
            raise DomainError("SUBJECT_MISMATCH", "Prospect does not own this leasing journey.")
        interaction, is_new = record_interaction(
            session,
            scope,
            event_id=event_id,
            customer_kind="PROSPECT",
            customer_id=prospect_id,
            journey_id=journey.id,
            message=message,
            received_at=at,
            event_type="MESSAGE" if operation is None else "CREATE_OFFER",
            operation_payload=operation,
        )
        if not is_new:
            if not interaction.saved_result_json:
                raise DomainError("IDEMPOTENCY_CONFLICT", "Event is not a leasing execution.")
            return interaction.saved_result_json, False, None
        if journey.state in {"RECOVERED", "LOST"}:
            raise DomainError("TERMINAL_JOURNEY", "This case has already ended.")
        if expected_version is not None and (
            journey.version != expected_version
            or (operation is not None and journey.state != "AT_RISK")
        ):
            raise DomainError("STALE_VERSION", "Refresh this journey and try again.")
        if operation is not None:
            apartment = scope.get(session, Apartment, operation["apartment_id"])
            prospect = scope.get(session, Prospect, prospect_id)
            if eligibility_reasons(prospect, apartment):
                raise DomainError(
                    "INELIGIBLE_APARTMENT", "Apartment does not meet saved requirements."
                )
            answered = answered_offers(session, scope, journey.property_id)
            refused = answer_reasons(prospect, apartment, answered)
            if refused:
                raise DomainError(refused[0], CHOICE_REFUSED[refused[0]])
        said = small_letters(message or "")
        # Plain-text interest/acceptance is never authority to accept an offer.
        confirmation = operation is None and bool(re.search(YES, said))
        clear_no = bool(re.search(CLEAR_NO, said))
        rejection = operation is not None or clear_no or bool(re.search(CONCERN, said))
        if not live and operation is None and rejection and not confirmation:
            record_rejection(session, scope, journey, interaction, clock())
        run = AgentRun(
            **scope.values(journey.property_id),
            interaction_id=interaction.id,
            started_at=at,
            deadline_at=at + timedelta(seconds=60),
            status="RUNNING",
            policy_version="leasing-v2",
            limits_json=budget.snapshot(),
        )
        session.add(run)
        session.flush()
        append_audit(
            session,
            scope,
            journey,
            interaction,
            kind="LEASING_RUN_STARTED",
            at=at,
            run_id=run.id,
            result_json={"mode": "LIVE" if live else "MOCK"},
        )
        result = {
            "event_id": interaction.event_id,
            "interaction_id": interaction.id,
            "run_id": run.id,
            "journey_id": journey.id,
            "processing_status": "PROCESSING",
            "run_status": "RUNNING",
            "needs_review": False,
            "partial_effects": False,
            "outcome": "RUNNING",
            "reply": "Processing.",
            "offer_id": None,
            "committed_effect_ids": [],
            "error": None,
        }
        interaction.processing_status, interaction.saved_result_json = "PROCESSING", result
        return (
            result,
            True,
            {
                "version": journey.version,
                "process_rejection": rejection and not confirmation,
                "clear_no": clear_no,
                "confirmation": confirmation,
            },
        )


def finish_run(
    store,
    scope,
    initial,
    *,
    outcome,
    reply,
    clock,
    budget,
    evidence=None,
    error=None,
    offer_id=None,
    failed=False,
    usage=None,
    summary=None,
):
    with store.session(write=True) as session:
        interaction = scope.get(session, Interaction, initial["interaction_id"])
        run = scope.get(session, AgentRun, initial["run_id"])
        # A timeout reconciled by another request must never be overwritten by late work.
        if run.status != "RUNNING":
            return interaction.saved_result_json
        journey = leasing_journey(session, scope, interaction.journey_id)
        effects = session.scalars(
            select(AuditEvent.id).where(
                AuditEvent.interaction_id == interaction.id,
                AuditEvent.kind.in_(("STATE_TRANSITION", "OFFER_SUPERSEDED", "REJECTION_RECEIVED")),
            )
        ).all()
        at = clock()
        if at >= run.deadline_at:
            error, failed = "RUN_TIMEOUT", True
        status = (
            "TIMED_OUT"
            if error == "RUN_TIMEOUT"
            else ("PARTIAL" if failed and effects else "FAILED" if failed else "SUCCEEDED")
        )
        result = {
            **initial,
            "processing_status": "COMPLETED",
            "run_status": status,
            "needs_review": error is not None
            or outcome in {"NEEDS_REVIEW", "NO_ELIGIBLE_ALTERNATIVE"},
            "partial_effects": failed and bool(effects),
            "outcome": outcome,
            "reply": reply,
            "error": error,
            "offer_id": offer_id,
            "committed_effect_ids": effects,
        }
        run.status, run.ended_at, run.reply_text = status, at, reply
        run.needs_review, run.partial_effects = result["needs_review"], result["partial_effects"]
        run.error_code, run.limits_json = error, budget.snapshot()
        run.latency_ms = max(0, int((at - run.started_at).total_seconds() * 1000))
        if evidence is not None:
            run.evidence_json = evidence
        run.usage_json = (
            usage
            if usage is not None
            else {
                "mode": "MOCK",
                "actual_usage": None,
                "reserved_tokens": budget.reserved_tokens,
            }
        )
        run.decision_summary_json = {
            "outcome": outcome,
            "offer_id": offer_id,
            "error": error,
            **(summary or {}),
        }
        interaction.processing_status, interaction.saved_result_json = "COMPLETED", result
        append_audit(
            session,
            scope,
            journey,
            interaction,
            kind="LEASING_RUN_FINISHED",
            at=at,
            run_id=run.id,
            result_json={"status": status, "outcome": outcome, "error": error},
        )
        return result


def saved_event(store, scope, event_id, *, clock):
    with store.session(write=True) as session:
        item = session.scalar(
            select(Interaction).where(Interaction.event_id == event_id, *scope.filters(Interaction))
        )
        if item is None or not item.saved_result_json:
            raise DomainError("RESOURCE_NOT_FOUND", "Leasing execution not found.", 404)
        run = session.scalar(select(AgentRun).where(AgentRun.interaction_id == item.id))
        if run and run.status == "RUNNING" and run.deadline_at <= clock():
            conditions = [AuditEvent.interaction_id == item.id]
            if not item.resident_id:
                conditions.append(AuditEvent.kind == "STATE_TRANSITION")
            effects = session.scalars(select(AuditEvent.id).where(*conditions)).all()
            run.status, run.ended_at, run.error_code = "TIMED_OUT", clock(), "RUN_TIMEOUT"
            run.needs_review, run.partial_effects = True, bool(effects)
            item.processing_status = "NEEDS_REVIEW"
            item.saved_result_json = {
                **item.saved_result_json,
                "processing_status": "NEEDS_REVIEW",
                "run_status": "TIMED_OUT",
                "outcome": "NEEDS_REVIEW",
                "needs_review": True,
                "partial_effects": bool(effects),
                "error": "RUN_TIMEOUT",
                "committed_effect_ids": effects,
                "reply": "Execution timed out. Review saved effects before retrying.",
            }
            append_audit(
                session,
                scope,
                scope.get(session, Journey, item.journey_id),
                item,
                kind="MAINTENANCE_RUN_TIMED_OUT" if item.resident_id else "LEASING_RUN_TIMED_OUT",
                at=clock(),
                run_id=run.id,
                effect_key=f"{run.id}:timed-out",
                result_json={"error": "RUN_TIMEOUT"},
            )
        return item.saved_result_json
