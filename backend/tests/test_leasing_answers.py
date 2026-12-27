"""What earlier answers mean: an apartment is accepted once, and a no is respected."""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier
from uuid import uuid4

import pytest
from app.contracts.leasing import LeasingCommand
from app.models import Apartment, LeasingOffer, Prospect
from app.seed_ids import fixture_id
from app.services.leasing_commands import audit_rejected_command
from conftest import PROPERTY_IDS
from sqlalchemy import func, select
from test_live_workflows import adapter_for

# In the starter data, customer 2 has an open offer for apartment 102 and customer 3 has none yet.
HOME, OTHER_HOME = fixture_id("apartment:102"), fixture_id("apartment:103")
TAKEN, DECLINED = "ACCEPTED_BY_ANOTHER_CUSTOMER", "DECLINED_BY_CUSTOMER"


def path(customer, end=""):
    return f"/api/v1/journeys/{fixture_id(f'leasing:{customer}')}{end}"


def case(client, customer):
    return client.get(path(customer)).json()["journey"]


def offers(client, customer):
    return client.get(path(customer, "/offers")).json()["items"]


def offered(client, customer):
    return [(offer["apartment_id"], offer["status"]) for offer in offers(client, customer)]


def shown(scripted):
    """The apartments a real AI could choose from, and how many there are in all."""
    context = json.loads(scripted.calls[0]["input"][0]["content"])["context"]
    return [home["id"] for home in context["eligible_alternatives"]], context["eligible_total"]


def matches(client, customer):
    found = client.get(path(customer, "/alternatives")).json()
    return [item["apartment"]["id"] for item in found["items"]], found["exclusions"]


def say(client, customer, message="This is still too expensive for me."):
    body = {
        "event_id": str(uuid4()),
        "customer": {"kind": "PROSPECT", "id": fixture_id(f"prospect:{customer}")},
        "workflow": "LEASING",
        "journey_id": fixture_id(f"leasing:{customer}"),
        "message": message,
    }
    return client.post("/api/v1/events", json=body).json()


def answer(client, customer, action="ACCEPT_OFFER"):
    """Sends the customer's answer to their newest offer. The same body can be sent again."""
    body = {
        "event_id": str(uuid4()),
        "expected_journey_version": case(client, customer)["version"],
        "command": {"type": action, "offer_id": offers(client, customer)[0]["id"]},
    }
    return client.post(path(customer, "/commands"), json=body), body


def choose(client, customer, home):
    body = {
        "event_id": str(uuid4()),
        "apartment_id": home,
        "expected_journey_version": case(client, customer)["version"],
    }
    return client.post(path(customer, "/offers"), json=body)


def change(store, model, name, **values):
    """The app has no step for a new rent or new needs, so this writes them to the records."""
    with store.session(write=True) as session:
        record = session.get(model, fixture_id(name))
        for field, value in values.items():
            setattr(record, field, value)
        record.version += 1


def times_accepted(store, home):
    accepted = LeasingOffer.apartment_id == home, LeasingOffer.status == "ACCEPTED"
    with store.session() as session:
        return session.scalar(select(func.count(LeasingOffer.id)).where(*accepted))


@pytest.fixture
def two_offers(leasing_api):
    """Customers 2 and 3 both have an open offer for apartment 102, and 103 fits them as well."""
    client, store, now = leasing_api
    change(store, Apartment, "apartment:103", monthly_rent_cents=174000)
    assert say(client, 3)["outcome"] == "OFFER_CREATED"
    assert [offers(client, number)[0]["apartment_id"] for number in (2, 3)] == [HOME, HOME]
    now[0] += timedelta(minutes=1)
    return client, store, now


def test_a_second_acceptance_is_refused_and_leads_to_another_offer(two_offers):
    client, store, now = two_offers
    assert answer(client, 2)[0].status_code == 201
    now[0] += timedelta(minutes=8)
    # An accepted offer still counts when its own 15 minutes are over.
    assert datetime.fromisoformat(offers(client, 2)[0]["expires_at"]) < now[0]
    refused, body = answer(client, 3)
    assert refused.status_code == 409 and refused.json()["code"] == TAKEN
    assert "Another customer has already accepted the apartment" in refused.json()["detail"]
    assert times_accepted(store, HOME) == 1

    # Their offer has ended, so the team can go on at once.
    ended = offers(client, 3)[0]
    assert ended["status"] == "EXPIRED" and ended["accepted_at"] is None
    assert datetime.fromisoformat(ended["expires_at"]) == now[0]
    after = case(client, 3)
    assert after["state"] == "AT_RISK"
    events = client.get(path(3, "/timeline?limit=100")).json()["events"]["items"]
    newest = sorted(events, key=lambda event: event["sequence"])[-3:]
    assert [(event["kind"], event["actor_kind"]) for event in newest] == [
        ("COMMAND_REJECTED", "OPERATOR"),
        ("OFFER_SUPERSEDED", "POLICY"),
        ("STATE_TRANSITION", "POLICY"),
    ]

    # The same request again gets the same answer and changes nothing.
    again = client.post(path(3, "/commands"), json=body)
    assert (again.status_code, again.json()) == (409, refused.json())
    assert case(client, 3) == after

    assert matches(client, 3)[0] == [OTHER_HOME]
    assert choose(client, 3, OTHER_HOME).json()["outcome"] == "OFFER_CREATED"
    assert answer(client, 3)[0].status_code == 201


def test_only_one_of_two_acceptances_at_the_same_moment_is_saved(two_offers):
    client, store, _ = two_offers
    ready = {number: (case(client, number), offers(client, number)[0]) for number in (2, 3)}
    start = Barrier(2)

    def accept(number):
        journey, offer = ready[number]
        body = {
            "event_id": f"race:{number}",
            "expected_journey_version": journey["version"],
            "command": {"type": "ACCEPT_OFFER", "offer_id": offer["id"]},
        }
        start.wait(timeout=5)
        return client.post(path(number, "/commands"), json=body)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = sorted(pool.map(accept, ready), key=lambda response: response.status_code)
    assert first.status_code == 201 and second.status_code == 409
    assert second.json()["code"] == TAKEN and times_accepted(store, HOME) == 1
    assert {case(client, number)["state"] for number in ready} == {"RECOVERED", "AT_RISK"}


def test_a_refused_yes_never_counts_as_a_no(two_offers):
    client, _, now = two_offers
    answer(client, 3)
    assert answer(client, 2)[0].status_code == 409
    now[0] += timedelta(minutes=1)
    assert say(client, 2)["outcome"] == "OFFER_CREATED"
    assert offered(client, 2) == [(OTHER_HOME, "OFFERED"), (HOME, "EXPIRED")]


def test_a_refused_yes_changes_nothing_when_the_offer_has_ended_in_the_meantime(two_offers):
    client, store, now = two_offers
    late = LeasingCommand(
        event_id="late",
        expected_journey_version=case(client, 2)["version"],
        command={"type": "ACCEPT_OFFER", "offer_id": offers(client, 2)[0]["id"]},
    )
    assert answer(client, 2, "REJECT_OFFER")[0].status_code == 201
    before = case(client, 2)
    scope, journey = store.scope(PROPERTY_IDS), fixture_id("leasing:2")
    audit_rejected_command(store, scope, journey, late, TAKEN, clock=lambda: now[0])
    assert case(client, 2) == before and offered(client, 2) == [(HOME, "REJECTED")]


def test_an_accepted_apartment_is_not_offered_to_anyone_else(two_offers):
    client, _, now = two_offers
    answer(client, 3)
    assert say(client, 2)["outcome"] == "OFFER_CREATED"
    assert offers(client, 2)[0]["apartment_id"] == OTHER_HOME
    homes, reasons = matches(client, 2)
    assert homes == [OTHER_HOME] and reasons[TAKEN] == 1
    # The customer who accepted it still finds it in their own list.
    homes, reasons = matches(client, 3)
    assert homes == [HOME, OTHER_HOME] and TAKEN not in reasons
    # Someone can still have the list from before on their screen.
    now[0] += timedelta(minutes=16)
    answer(client, 2, "EXPIRE_OFFER")
    refused = choose(client, 2, HOME)
    assert refused.status_code == 409 and refused.json()["code"] == TAKEN
    assert "Another customer has already accepted" in refused.json()["detail"]


@pytest.mark.parametrize("how", ["with a button", "in a new message"])
def test_a_declined_apartment_is_not_offered_again(two_offers, how):
    client, _, _ = two_offers
    if how == "with a button":
        assert answer(client, 3, "REJECT_OFFER")[0].status_code == 201
    assert say(client, 3)["outcome"] == "OFFER_CREATED"
    second, first = offers(client, 3)
    assert (first["apartment_id"], first["status"]) == (HOME, "REJECTED")
    assert second["apartment_id"] == OTHER_HOME

    assert answer(client, 3, "REJECT_OFFER")[0].status_code == 201
    refused = choose(client, 3, HOME)
    assert refused.status_code == 409 and refused.json()["code"] == DECLINED
    assert "This customer has already declined" in refused.json()["detail"]
    homes, reasons = matches(client, 3)
    assert homes == [] and reasons[DECLINED] == 2
    assert say(client, 3)["outcome"] == "NO_ELIGIBLE_ALTERNATIVE"
    # A no is about one customer only, and each of them keeps their own.
    assert HOME in matches(client, 2)[0]
    assert answer(client, 2, "REJECT_OFFER")[0].status_code == 201
    assert not any(HOME in matches(client, number)[0] for number in (2, 3))


@pytest.mark.parametrize("marked", [False, True])
def test_a_concern_after_the_15_minutes_is_a_no_too(two_offers, marked):
    client, _, now = two_offers
    now[0] += timedelta(minutes=16)
    if marked:
        assert answer(client, 3, "EXPIRE_OFFER")[0].status_code == 201
    assert say(client, 3)["outcome"] == "OFFER_CREATED"
    assert offered(client, 3) == [(OTHER_HOME, "OFFERED"), (HOME, "REJECTED")]


@pytest.mark.parametrize(
    "message,is_a_no",
    [
        # Each of these depends on one word or phrase only.
        ("Can you show me a different one?", True),
        ("Do you have a cheaper one?", True),
        ("Do you have a bigger one?", True),
        ("Can you go a bit lower?", True),
        ("We can't afford that.", True),
        ("We would prefer the ground floor.", True),
        ("It is too far from my work.", True),
        ("That is over my budget", True),
        ("The price is more than we can pay.", True),
        ("The rent is a bit high, could you do 1,700?", True),
        ("We want two bedrooms.", True),
        ("We don't like the location.", True),
        ("Nope", True),
        ("No, thank you.", True),
        ("They said no to it.", True),
        ("they dont want it", True),
        ("They declined it.", True),
        ("We are not interested.", True),
        # Phones write a curly apostrophe.
        ("They don\u2019t want this one.", True),
        ("I don't want to wait much longer.", False),
        ("I don't want the offer to expire.", False),
        ("There is no hurry.", False),
        ("Does the rent include water?", False),
        ("How far is it from the train station?", False),
        ("What do you need from us?", False),
        # Both words contain "rent".
        ("My parents would like to see it on Friday.", False),
        ("What is my current status?", False),
    ],
)
def test_which_messages_are_a_no(two_offers, message, is_a_no):
    client, _, now = two_offers
    # The answer buttons are gone after the 15 minutes, so then a no can only be written down.
    now[0] += timedelta(minutes=16)
    result = say(client, 3, message)
    if is_a_no:
        assert offered(client, 3) == [(OTHER_HOME, "OFFERED"), (HOME, "REJECTED")]
    else:
        assert offered(client, 3) == [(HOME, "OFFERED")]
        assert result["outcome"] == "NEEDS_REVIEW" and "changed nothing" in result["reply"]


@pytest.mark.parametrize("message", ["Yes, I'll take it.", "No problem, that price works for me."])
def test_a_yes_in_a_message_changes_nothing_and_says_what_to_do(two_offers, message):
    client, _, _ = two_offers
    result = say(client, 3, message)
    assert result["outcome"] == "CONFIRMATION_REQUIRED"
    assert "Save a yes to an open offer with the answer buttons." in result["reply"]
    assert offered(client, 3) == [(HOME, "OFFERED")]


def test_a_no_in_a_message_is_about_the_last_offer(two_offers):
    client, _, now = two_offers
    assert answer(client, 3, "REJECT_OFFER")[0].status_code == 201
    assert choose(client, 3, OTHER_HOME).json()["outcome"] == "OFFER_CREATED"
    now[0] += timedelta(minutes=16)
    assert answer(client, 3, "EXPIRE_OFFER")[0].status_code == 201
    assert say(client, 3)["outcome"] == "NO_ELIGIBLE_ALTERNATIVE"
    assert offered(client, 3) == [(OTHER_HOME, "REJECTED"), (HOME, "REJECTED")]


@pytest.mark.parametrize(
    "record,values,offered_again",
    [
        (Apartment, {"monthly_rent_cents": 169900}, True),
        (Apartment, {"monthly_rent_cents": 170000}, False),
        (Apartment, {"monthly_rent_cents": 171000}, False),
        (Prospect, {"budget_cents": 180000}, True),
        (Prospect, {"budget_cents": 172000}, True),
        (Prospect, {"pets_required": False}, True),
        (Prospect, {"display_name": "Another name"}, False),
    ],
)
def test_a_no_stands_until_the_rent_drops_or_the_needs_change(
    leasing_api, record, values, offered_again
):
    client, store, now = leasing_api
    say(client, 3)
    assert answer(client, 3, "REJECT_OFFER")[0].status_code == 201
    assert matches(client, 3)[0] == []
    change(store, record, "apartment:102" if record is Apartment else "prospect:3", **values)
    assert (HOME in matches(client, 3)[0]) is offered_again
    if offered_again:
        # A new no counts for the new rent and the new needs.
        now[0] += timedelta(minutes=1)
        assert choose(client, 3, HOME).json()["outcome"] == "OFFER_CREATED"
        assert answer(client, 3, "REJECT_OFFER")[0].status_code == 201
        assert HOME not in matches(client, 3)[0]


def test_the_reasons_saved_with_an_offer_keep_their_words(leasing_api):
    """An older no is compared with them. With other words here, it would stop counting."""
    client, _, _ = leasing_api
    say(client, 3)
    assert offers(client, 3)[0]["matching_rationale"] == [
        "Same saved property/location.",
        "Matches the saved 1-bedroom requirement.",
        "Listed rent is 5000 USD cents below the saved maximum budget.",
        "Pets are allowed as required.",
    ]


def test_a_no_to_an_offer_without_saved_reasons_stands_until_the_rent_drops(leasing_api):
    client, store, _ = leasing_api
    # The offers in the starter data are like the ones that the first versions saved.
    assert offers(client, 2)[0]["matching_rationale"] == []
    assert answer(client, 2, "REJECT_OFFER")[0].status_code == 201
    assert matches(client, 2)[0] == []
    change(store, Apartment, "apartment:102", monthly_rent_cents=165000)
    assert matches(client, 2)[0] == [HOME]


@pytest.mark.parametrize("real_ai", [False, True])
def test_an_offer_that_ran_out_is_not_a_no(leasing_api, real_ai):
    client, _, now = leasing_api
    say(client, 3)
    now[0] += timedelta(minutes=16)
    assert answer(client, 3, "EXPIRE_OFFER")[0].status_code == 201
    # Scripted answers, so nothing is sent anywhere.
    scripted = adapter_for(client, concern="pricing") if real_ai else None
    assert choose(client, 3, HOME).json()["outcome"] == "OFFER_CREATED"
    assert offered(client, 3) == [(HOME, "OFFERED"), (HOME, "EXPIRED")]
    if scripted:
        assert shown(scripted) == ([HOME], 1)


@pytest.mark.parametrize("minutes", [0, 16])
def test_a_real_ai_is_not_shown_the_apartment_that_is_being_declined(two_offers, minutes):
    client, _, now = two_offers
    now[0] += timedelta(minutes=minutes)
    scripted = adapter_for(client, concern="pricing", no_inventory=True)
    say(client, 3)
    assert shown(scripted) == ([OTHER_HOME], 1)
    assert offers(client, 3)[0]["status"] == "REJECTED"


def test_a_real_ai_cannot_offer_the_apartment_that_is_being_declined(two_offers):
    client, _, _ = two_offers
    # The scripted answers ask for apartment 102, although it was not shown.
    adapter_for(client, concern="pricing")
    assert say(client, 3)["error"] == "INVALID_SELECTION"
    assert offered(client, 3) == [(HOME, "OFFERED")]


def test_a_clear_no_counts_whatever_a_real_ai_makes_of_it(two_offers):
    client, _, _ = two_offers
    adapter_for(client, concern="other", no_inventory=True)
    say(client, 3, "No, thank you.")
    assert offered(client, 3) == [(HOME, "REJECTED")]


def test_the_starter_data_has_no_open_offer_for_an_accepted_apartment(m2_store):
    with m2_store.session() as session:
        found = session.execute(select(LeasingOffer.status, LeasingOffer.apartment_id)).all()
    accepted, still_open = (
        {home for status, home in found if status == wanted} for wanted in ("ACCEPTED", "OFFERED")
    )
    assert accepted and still_open and not accepted & still_open
