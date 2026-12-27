from datetime import timedelta

from app.models import AgentRun, Apartment, AuditEvent, Journey, LeasingOffer
from app.seed_ids import fixture_id
from sqlalchemy import event, func, select


def rejection(
    client,
    event_id="m3:pricing",
    message="This apartment is too expensive for my budget.",
    version=None,
):
    return client.post(
        "/api/v1/events",
        json={
            "event_id": event_id,
            "customer": {"kind": "PROSPECT", "id": fixture_id("prospect:3")},
            "workflow": "LEASING",
            "journey_id": fixture_id("leasing:3"),
            "message": message,
            **({} if version is None else {"expected_journey_version": version}),
        },
    )


def command(client, offer_id, action="ACCEPT_OFFER", event_id="m3:accept", version=None):
    journey_id = fixture_id("leasing:3")
    if version is None:
        version = client.get(f"/api/v1/journeys/{journey_id}").json()["journey"]["version"]
    return client.post(
        f"/api/v1/journeys/{journey_id}/commands",
        json={
            "event_id": event_id,
            "expected_journey_version": version,
            "command": {"type": action, "offer_id": offer_id},
        },
    )


def test_pricing_offer_and_explicit_recovery_update_real_kpi(leasing_api):
    client, store, now = leasing_api
    response = rejection(client)
    assert response.status_code == 201
    result = response.json()
    assert result["outcome"] == "OFFER_CREATED" and not result["needs_review"]
    assert "offers 1 bedroom at a listed monthly rent of $1,700.00" in result["reply"]
    with store.session() as session:
        journey = session.get(Journey, fixture_id("leasing:3"))
        offer = session.get(LeasingOffer, result["offer_id"])
        run = session.get(AgentRun, result["run_id"])
        assert journey.state == "ALTERNATIVE_OFFERED" and journey.recovered_at is None
        assert offer.apartment_id == fixture_id("apartment:102")
        assert offer.expires_at - offer.created_at == timedelta(minutes=15)
        assert offer.message == result["reply"] and offer.matching_rationale_json
        assert run.evidence_json[0]["context"]["alternatives"]["exclusions"]["UNAVAILABLE"] == 2
        assert run.evidence_json[1]["model_request"]["rent_cents"] == 170000
        assert run.limits_json["model_calls"] == 1 and run.limits_json["retries"] == 0
        assert session.get(Apartment, offer.apartment_id).availability == "AVAILABLE"
        baseline_risk = journey.first_at_risk_at
    now[0] += timedelta(minutes=1)
    accepted = command(client, result["offer_id"])
    assert accepted.status_code == 201 and accepted.json()["outcome"] == "ACCEPTED"
    now[0] += timedelta(microseconds=1)
    metrics = client.get("/api/v1/metrics").json()["metrics"]["leasing_recovery_rate"]
    assert (metrics["numerator"], metrics["denominator"]) == (2, 3)
    with store.session() as session:
        journey = session.get(Journey, fixture_id("leasing:3"))
        assert journey.state == "RECOVERED" and journey.first_at_risk_at == baseline_risk
        assert journey.recovered_at == session.get(LeasingOffer, result["offer_id"]).accepted_at
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.kind == "ACCEPT_OFFER", AuditEvent.journey_id == journey.id)
            )
            == 1
        )


def test_a_message_for_an_older_state_cannot_replace_a_newer_offer(leasing_api):
    client, store, _ = leasing_api
    shown = client.get(f"/api/v1/journeys/{fixture_id('leasing:3')}").json()["journey"]["version"]
    newer = rejection(client).json()["offer_id"]
    late = rejection(client, "m3:late", "I need two bedrooms.", shown)
    assert late.status_code == 409 and late.json()["code"] == "STALE_VERSION"
    with store.session() as session:
        assert session.get(LeasingOffer, newer).status == "OFFERED"
        now = session.get(Journey, fixture_id("leasing:3")).version
    assert rejection(client, "m3:fresh", "It is still too expensive.", now).status_code == 201


def test_duplicate_input_and_acceptance_return_saved_effects(leasing_api):
    client, store, _ = leasing_api
    first = rejection(client).json()
    assert rejection(client).status_code == 200
    assert rejection(client).json() == first
    conflict = rejection(client, message="A different pricing message")
    assert conflict.status_code == 409
    assert command(client, first["offer_id"], version=3).status_code == 201
    assert command(client, first["offer_id"], version=3).status_code == 200
    assert rejection(client).json() == first
    with store.session() as session:
        assert session.scalar(select(func.count()).select_from(AgentRun)) == 1
        assert session.scalar(select(func.count()).select_from(LeasingOffer)) == 3


def test_expired_acceptance_is_audited_without_changing_offer_or_journey(leasing_api):
    client, store, now = leasing_api
    offered = rejection(client).json()
    now[0] += timedelta(minutes=15)
    rejected = command(client, offered["offer_id"])
    assert rejected.status_code == 409 and rejected.json()["code"] == "OFFER_EXPIRED"
    assert command(client, offered["offer_id"]).status_code == 409
    with store.session() as session:
        assert session.get(Journey, fixture_id("leasing:3")).state == "ALTERNATIVE_OFFERED"
        offer = session.get(LeasingOffer, offered["offer_id"])
        assert offer.status == "OFFERED" and offer.accepted_at is None
        assert (
            session.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.kind == "COMMAND_REJECTED")
            )
            == 1
        )
    expired = command(client, offered["offer_id"], "EXPIRE_OFFER", "m3:expire")
    assert expired.status_code == 201
    assert (
        client.get(f"/api/v1/journeys/{fixture_id('leasing:3')}").json()["journey"]["state"]
        == "AT_RISK"
    )


def test_expiry_is_checked_after_waiting_for_writer_lock(leasing_api):
    client, store, now = leasing_api
    offer_id = rejection(client).json()["offer_id"]
    now[0] += timedelta(minutes=14, seconds=59)
    engine = client.app.state.store.engine
    changed = []

    def after_wait(connection, cursor, statement, parameters, context, executemany):
        if statement == "BEGIN IMMEDIATE" and not changed:
            now[0] += timedelta(seconds=2)
            changed.append(True)

    event.listen(engine, "after_cursor_execute", after_wait)
    try:
        response = command(client, offer_id)
    finally:
        event.remove(engine, "after_cursor_execute", after_wait)
    assert response.status_code == 409 and response.json()["code"] == "OFFER_EXPIRED"
    with store.session() as session:
        assert session.get(LeasingOffer, offer_id).accepted_at is None


def test_rejection_preserves_history_and_allows_new_offer(leasing_api):
    client, store, _ = leasing_api
    # They get the declined apartment only once, so the new offer is for another one.
    with store.session(write=True) as session:
        session.get(Apartment, fixture_id("apartment:103")).monthly_rent_cents = 174000
    first = rejection(client).json()
    response = command(client, first["offer_id"], "REJECT_OFFER", "m3:reject")
    assert response.status_code == 201
    journey_id = fixture_id("leasing:3")
    version = client.get(f"/api/v1/journeys/{journey_id}").json()["journey"]["version"]
    body = {
        "event_id": "m3:manual",
        "apartment_id": fixture_id("apartment:103"),
        "expected_journey_version": version,
    }
    response = client.post(f"/api/v1/journeys/{journey_id}/offers", json=body)
    assert response.status_code == 201 and response.json()["offer_id"] != first["offer_id"]
    with store.session(write=True) as session:
        session.get(Apartment, fixture_id("apartment:103")).availability = "UNAVAILABLE"
    assert client.post(f"/api/v1/journeys/{journey_id}/offers", json=body).status_code == 200
    with store.session() as session:
        assert session.get(LeasingOffer, first["offer_id"]).status == "REJECTED"


def test_no_eligible_inventory_creates_no_offer(leasing_api):
    client, store, _ = leasing_api
    with store.session(write=True) as session:
        session.get(Apartment, fixture_id("apartment:102")).availability = "UNAVAILABLE"
    response = rejection(client)
    assert response.status_code == 201 and response.json()["outcome"] == "NO_ELIGIBLE_ALTERNATIVE"
    assert response.json()["offer_id"] is None
    with store.session() as session:
        assert session.get(Journey, fixture_id("leasing:3")).state == "AT_RISK"
        assert session.scalar(select(func.count()).select_from(LeasingOffer)) == 2
        assert session.get(AgentRun, response.json()["run_id"]).limits_json["model_calls"] == 0
