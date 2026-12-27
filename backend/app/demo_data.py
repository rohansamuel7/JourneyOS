"""Sample data for showing JourneyOS: two made-up properties and a week of their cases.

    python -m app.demo_data FILE                 makes it new in FILE
    uvicorn app.demo_data:demo_app --factory     opens the file in DATABASE_URL

The starter data in seed.py stays small, because the tests and the quality checks count on it. The
app has no way to add properties, apartments, people or a prospect's first message, so those are
written here. Every step after that goes through the services that the API uses, always with the
mock model.
"""

import asyncio
import os
import sqlite3
import sys
from contextlib import closing
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.engine import make_url

from app.agent.model import MockModelAdapter
from app.config import Settings
from app.contracts.leasing import LeasingCommand
from app.contracts.maintenance import MaintenanceEvent, WorkCommandBody
from app.models import Apartment, Journey, LeasingOffer, Property, Prospect, Resident
from app.models.base import utcnow
from app.repositories.store import DataStore, StoreInfo
from app.seed_ids import fixture_id
from app.services.interactions import record_interaction
from app.services.journeys import create_journey, transition_journey
from app.services.leasing_commands import execute_command
from app.services.leasing_runtime import execute_leasing
from app.services.maintenance_commands import execute_work_command
from app.services.maintenance_runtime import execute_maintenance
from app.services.work_order_actions import work_case

JUNIPER, LARKWICK = fixture_id("property:juniper"), fixture_id("property:larkwick")
PROPERTY_IDS = (JUNIPER, LARKWICK)


def ago(days: int, hours: int = 0, minutes: int = 0) -> timedelta:
    return timedelta(days=days, hours=hours, minutes=minutes)


# The name, the bedrooms, and the monthly rent of each apartment in dollars. Some numbers are in
# both properties on purpose, to show that the app never mixes them up.
JUNIPER_RENTS = {"101": 1900, "102": 1700, "201": 1650, "202": 1740, "301": 1680, "302": 1720}
LARKWICK_RENTS = {"101": 2650, "102": 2400, "201": 2350, "202": 2450, "301": 2500}
PROPERTIES = {
    JUNIPER: ("Juniper Court (synthetic)", 1, JUNIPER_RENTS),
    LARKWICK: ("Larkwick Hall (synthetic)", 2, LARKWICK_RENTS),
}
# Their last name and where they live. Every other apartment is free. The names are short because
# a longer one breaks in two on the narrow cards of a case.
RESIDENTS = {
    "Wren": ("Applecart", JUNIPER, "201"),
    "Hollis": ("Quillfern", JUNIPER, "301"),
    "Odette": ("Brambleby", JUNIPER, "302"),
    "Linus": ("Copperfox", LARKWICK, "201"),
    "Beatrix": ("Moonquill", LARKWICK, "202"),
    "Marigold": ("Pennyleaf", LARKWICK, "301"),
}
# Their last name, budget in dollars, pets, and how long ago they first asked about apartment 101.
PROSPECTS = {
    "Pia": ("Fernglow", JUNIPER, 1800, False, ago(4, 3)),
    "Otis": ("Marbleton", JUNIPER, 1750, True, ago(3, 2)),
    "Caspian": ("Nettleby", LARKWICK, 2450, True, ago(2, 1)),
    "Juno": ("Thistle", LARKWICK, 2500, False, ago(1, 2)),
}
# How long ago each step happened, which step of `Week` it is, and what that step needs to know.
STEPS = [
    # Juniper Court: an emergency, an urgent repair, and a problem that is reported twice.
    (ago(6, 2), "report", "outlet", "Odette", "The kitchen outlet is loose."),
    (ago(5, 22), "work", "outlet", "START_WORK"),
    (ago(5, 8), "work", "outlet", "RESOLVE_WORK", "Fixed the outlet to the wall and tested it."),
    (ago(5, 6), "work", "outlet", "CLOSE_WORK"),
    (ago(3, 3), "report", "ceiling", "Wren", "The living room ceiling is dripping."),
    (ago(3, 1), "work", "ceiling", "START_WORK"),
    (ago(2, 2), "report", "ceiling", "Wren", "The living room ceiling is still dripping."),
    (ago(2, 1, 30), "report", "sink", "Odette", "The bathroom sink drain is clogged."),
    (ago(1, 23), "work", "sink", "START_WORK"),
    (ago(1, 4), "report", "heating", "Hollis", "The bedroom heating has stopped working."),
    (ago(1, 2), "work", "heating", "START_WORK"),
    (ago(0, 3), "report", "dishwasher", "Hollis", "The kitchen dishwasher is leaking."),
    (ago(0, 0, 35), "report", "gas", "Wren", "There is a gas smell in the kitchen."),
    (ago(4, 2), "say", "Pia", "The rent for 101 is above my budget."),
    (ago(4, 1, 50), "answer", "Pia", "REJECT_OFFER"),
    (ago(2, 23), "say", "Otis", "Apartment 101 is too expensive for me."),
    (ago(2, 22, 52), "answer", "Otis", "ACCEPT_OFFER"),
    # Larkwick Hall: quicker repairs, and two offers that nobody answered. The first has expired.
    (ago(5, 2), "report", "socket", "Marigold", "The bedroom socket cover is cracked."),
    (ago(5, 1), "work", "socket", "START_WORK"),
    (ago(4, 21), "work", "socket", "RESOLVE_WORK", "Replaced the cover."),
    (ago(4, 20), "work", "socket", "CLOSE_WORK"),
    (ago(1, 0, 30), "report", "toilet", "Linus", "The bathroom toilet keeps running."),
    (ago(1), "work", "toilet", "START_WORK"),
    # Not a round time, because an average of exactly 4.25 hours is shown as 4.2 or 4.3 by chance.
    (ago(0, 20, 58), "work", "toilet", "RESOLVE_WORK", "Replaced the flush valve."),
    (ago(0, 2, 20), "report", "door", "Beatrix", "The bedroom door sticks."),
    (ago(0, 1, 30), "report", "cold", "Marigold", "The living room heating is not working."),
    (ago(0, 22), "say", "Caspian", "Apartment 101 is over my budget."),
    (ago(0), "say", "Juno", "Apartment 101 costs more than my budget."),
]


def _id(kind: str, name: str) -> str:
    return fixture_id(f"demo:{kind}:{name}")


def _clock(start: datetime):
    """Starts in the past and then runs on, so every step takes as long as it really does."""
    began = utcnow()
    return lambda: start + (utcnow() - began)


def _add_records(session, scope, start: datetime) -> None:
    taken = {(place, number) for _, place, number in RESIDENTS.values()}
    for place, (name, bedrooms, rents) in PROPERTIES.items():
        fields = scope.values(place)
        root = {key: value for key, value in fields.items() if key != "property_id"}
        session.add(Property(id=place, name=name, **root))
        session.flush()
        for number, rent in rents.items():
            session.add(
                Apartment(
                    id=_id("home", place + number),
                    unit_label=number,
                    monthly_rent_cents=rent * 100,
                    bedrooms=bedrooms,
                    pets_allowed=True,
                    availability="UNAVAILABLE" if (place, number) in taken else "AVAILABLE",
                    **fields,
                )
            )
    session.flush()
    for first, (last, place, number) in RESIDENTS.items():
        person = {"id": _id("person", first), "display_name": f"{first} {last}"}
        home = _id("home", place + number)
        session.add(Resident(**person, apartment_id=home, **scope.values(place)))
    for first, (last, place, budget, pets, before) in PROSPECTS.items():
        person = Prospect(
            id=_id("person", first),
            display_name=f"{first} {last}",
            budget_cents=budget * 100,
            required_bedrooms=PROPERTIES[place][1],
            pets_required=pets,
            interested_apartment_id=_id("home", place + "101"),
            **scope.values(place),
        )
        session.add(person)
        session.flush()
        asked, _ = record_interaction(
            session,
            scope,
            event_id=f"demo:first-message:{first}",
            customer_kind="PROSPECT",
            customer_id=person.id,
            journey_id=None,
            message="Hello, is apartment 101 still free?",
            received_at=start - before,
        )
        case = create_journey(session, scope, asked, "LEASING", identifier=_id("case", first))
        now = {"expected_version": case.version, "at": asked.received_at}
        transition_journey(session, scope, case.id, "ACTIVE", asked, **now)


class Week:
    """The steps, each through the service that the API uses for it."""

    def __init__(self, store: DataStore):
        self.store, self.scope = store, store.scope(PROPERTY_IDS)
        self.adapter, self.orders = MockModelAdapter(), {}

    async def report(self, event_id, clock, problem, resident, words):
        customer = {"kind": "RESIDENT", "id": _id("person", resident)}
        event = MaintenanceEvent(
            event_id=event_id, workflow="MAINTENANCE", customer=customer, message=words
        )
        result, _ = await execute_maintenance(
            self.store, self.scope, event, adapter=self.adapter, clock=clock
        )
        self.orders[problem] = result["work_order_id"]
        return result

    async def work(self, event_id, clock, problem, action, details=None):
        with self.store.session() as session:
            order, case = work_case(session, self.scope, self.orders[problem])
        body = WorkCommandBody(
            event_id=event_id,
            expected_journey_version=case.version,
            expected_work_order_version=order.version,
            command={"type": action, "details": details},
        )
        result, _ = execute_work_command(self.store, self.scope, order.id, body, clock=clock)
        return result

    async def say(self, event_id, clock, prospect, words):
        result, _ = await execute_leasing(
            self.store,
            self.scope,
            event_id=event_id,
            journey_id=_id("case", prospect),
            prospect_id=_id("person", prospect),
            message=words,
            adapter=self.adapter,
            clock=clock,
        )
        return result

    async def answer(self, event_id, clock, prospect, action):
        with self.store.session() as session:
            case = self.scope.get(session, Journey, _id("case", prospect))
            offers = select(LeasingOffer).where(LeasingOffer.journey_id == case.id)
            offer = session.scalars(offers).one()
        body = LeasingCommand(
            event_id=event_id,
            expected_journey_version=case.version,
            command={"type": action, "offer_id": offer.id},
        )
        result, _ = execute_command(self.store, self.scope, case.id, body, clock=clock)
        return result

    async def happen(self, start: datetime) -> None:
        in_order = sorted(STEPS, key=lambda step: step[0], reverse=True)
        for number, (before, step, *details) in enumerate(in_order, 1):
            result = await getattr(self, step)(f"demo:{number}", _clock(start - before), *details)
            if result["run_status"] != "SUCCEEDED":
                raise RuntimeError(f"Sample data: {step} {details} failed with {result['error']}.")


def holds_sample_data(file: Path) -> bool:
    """Whether a database was made here. No other one knows Larkwick Hall."""
    try:
        # It can be written to, because a demo that was cut off while saving needs a repair first.
        with closing(sqlite3.connect(f"{file.resolve().as_uri()}?mode=rw", uri=True)) as database:
            found = database.execute("SELECT 1 FROM properties WHERE id = ?", (LARKWICK,))
            return found.fetchone() is not None
    except sqlite3.Error:
        return False


def make_sample_data(file: Path, start: datetime | None = None) -> datetime:
    """Replaces the sample data in this file, and says when the waiting offer expires.

    The new data is made beside the old, which stays as it was if anything goes wrong.
    """
    if file.exists() and not holds_sample_data(file):
        raise ValueError(f"{file} is not sample data, so it was left as it is.")
    start, fresh = start or utcnow(), file.with_name(file.name + ".new")
    for leftover in (fresh, file.with_name(fresh.name + "-journal")):
        leftover.unlink(missing_ok=True)
    store = DataStore("sqlite:///" + fresh.as_posix())
    try:
        store.initialize()
        with store.session(write=True) as session:
            _add_records(session, store.scope(PROPERTY_IDS), start)
            session.get(StoreInfo, 1).seeded_at = start
        asyncio.run(Week(store).happen(start))
        with store.session() as session:
            expires = session.scalar(select(func.max(LeasingOffer.expires_at)))
    finally:
        store.close()
    # Left by a demo that was cut off while saving. It belongs to the old file only.
    file.with_name(file.name + "-journal").unlink(missing_ok=True)
    os.replace(fresh, file)
    return expires


def demo_app():
    """The normal app with both properties. It opens sample data only, and never a live model."""
    settings = Settings.from_environment()
    if not holds_sample_data(Path(make_url(settings.database_url).database or "")):
        raise ValueError("DATABASE_URL does not name a file with sample data. Nothing was opened.")
    from app.main import create_app

    demo = {"seed_demo": False, "allowed_property_ids": PROPERTY_IDS}
    return create_app(replace(settings, model_mode="mock", enable_live=False, **demo))


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m app.demo_data FILE")
    try:
        expires = make_sample_data(Path(sys.argv[1]))
    except (ValueError, OSError) as error:
        # The start file shows this in its window, where a traceback would only be in the way.
        raise SystemExit(f"  {error}") from error
    minutes = round((expires - utcnow()).total_seconds() / 60)
    time = f"{expires.astimezone():%I:%M %p}".lstrip("0")
    print("  This is fresh sample data, not your own records.")
    print("  What you change here is lost the next time you start this demo.")
    print(f"  One offer is waiting for an answer. It expires in {minutes} minutes, at {time}.")


if __name__ == "__main__":
    main()
