"""The sample data for showing JourneyOS, and that starting it can never harm another database."""

import shutil
import sqlite3
from collections import Counter
from contextlib import closing
from datetime import timedelta
from pathlib import Path

import pytest
from app.agent.model import MockModelAdapter
from app.config import Settings
from app.demo_data import JUNIPER, LARKWICK, PROPERTY_IDS, Week, demo_app, main, make_sample_data
from app.models import (
    Apartment,
    Base,
    Interaction,
    Journey,
    LeasingOffer,
    MaintenanceRequest,
    Prospect,
    Resident,
    WorkOrder,
)
from app.models.base import UTCDateTime
from app.repositories.store import DataStore
from app.services.metrics import calculate_metrics
from conftest import ANCHOR
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update


def address(file):
    return "sqlite:///" + file.as_posix()


@pytest.fixture(scope="module")
def made(tmp_path_factory):
    file = tmp_path_factory.mktemp("made") / "demo.sqlite3"
    make_sample_data(file, ANCHOR)
    return file


@pytest.fixture
def demo(made, tmp_path):
    """A copy for each test, because some of them change it."""
    return shutil.copy(made, tmp_path / "demo.sqlite3")


@pytest.fixture
def open_store():
    stores = []

    def opened(file):
        stores.append(DataStore(address(file)))
        stores[-1].initialize()
        return stores[-1]

    yield opened
    for store in stores:
        store.close()


def test_the_week_has_every_kind_of_case(demo, open_store):
    with open_store(demo).session() as session:

        def count(column):
            return Counter(session.scalars(select(column)))

        assert count(Apartment.property_id) == {JUNIPER: 6, LARKWICK: 5}
        assert count(Resident.property_id) == {JUNIPER: 3, LARKWICK: 3}
        assert count(Prospect.property_id) == {JUNIPER: 2, LARKWICK: 2}
        checks = session.scalars(select(MaintenanceRequest.triage_json))
        assert Counter(check["severity"] for check in checks) == {
            "EMERGENCY": 1,
            "HIGH": 2,
            "NORMAL": 8,
        }
        assert count(MaintenanceRequest.outcome)["DUPLICATE_PREVENTED"] == 1
        assert count(WorkOrder.status) == {"OPEN": 3, "IN_PROGRESS": 3, "RESOLVED": 1, "CLOSED": 2}
        assert count(Journey.state) == {
            "ESCALATED": 2,
            "TRIAGED": 1,
            "WORK_ORDER_CREATED": 1,
            "IN_PROGRESS": 3,
            "RESOLVED": 1,
            "CLOSED": 2,
            "RECOVERED": 1,
            "AT_RISK": 1,
            "ALTERNATIVE_OFFERED": 2,
        }


def test_there_is_one_offer_of_each_kind(demo, open_store):
    with open_store(demo).session() as session:
        offers = session.scalars(select(LeasingOffer).order_by(LeasingOffer.created_at)).all()
    assert [(offer.status, offer.expires_at > ANCHOR) for offer in offers] == [
        ("REJECTED", False),
        ("ACCEPTED", False),
        ("OFFERED", False),
        ("OFFERED", True),
    ]
    assert timedelta(minutes=15) <= offers[-1].expires_at - ANCHOR < timedelta(minutes=30)


def test_everything_happened_in_the_last_seven_days(demo, open_store):
    columns = [column for table in Base.metadata.tables.values() for column in table.columns]
    dates = [column for column in columns if isinstance(column.type, UTCDateTime)]
    with open_store(demo).session() as session:
        for date in dates:
            first, last = session.execute(select(func.min(date), func.max(date))).one()
            # ANCHOR is years away, so a row with the real time instead of its own would stand out.
            if first is not None:
                assert ANCHOR - timedelta(days=7) < first, date
                assert last < ANCHOR + timedelta(hours=1), date


@pytest.mark.parametrize(
    "chosen,open_cases,won_back,hours,duplicates",
    [
        (None, 10, (1, 4), 8.8, 1),
        (JUNIPER, 6, (1, 2), 18.0, 1),
        (LARKWICK, 4, (0, 2), 4.3, 0),
    ],
)
def test_the_properties_have_different_figures(
    demo, open_store, chosen, open_cases, won_back, hours, duplicates
):
    store, now = open_store(demo), ANCHOR + timedelta(minutes=5)
    period = {"start": now - timedelta(days=7), "end": now, "now": now}
    with store.session() as session:
        scope = store.scope(PROPERTY_IDS)
        figures = calculate_metrics(session, scope, property_id=chosen, **period).metrics
    leasing = figures.leasing_recovery_rate
    assert figures.active_journeys.value == open_cases
    assert (leasing.numerator, leasing.denominator) == won_back
    assert figures.average_maintenance_resolution_time.value == hours
    assert figures.duplicate_maintenance_work_orders_prevented.value == duplicates


def test_every_start_is_fresh(demo, open_store):
    store, later = open_store(demo), ANCHOR + timedelta(days=1)
    with store.session(write=True) as session:
        session.execute(update(Resident).values(display_name="Changed during a demo"))
    store.close()
    # What a start leaves behind when its window is closed too early.
    demo.with_name("demo.sqlite3.new").write_text("half")
    demo.with_name("demo.sqlite3.new-journal").write_text("half")

    make_sample_data(demo, later)

    assert [file.name for file in demo.parent.iterdir()] == ["demo.sqlite3"]
    with open_store(demo).session() as session:
        assert "Changed during a demo" not in session.scalars(select(Resident.display_name)).all()
        assert session.scalar(select(func.count(Journey.id))) == 14
        assert session.scalar(select(func.max(Interaction.received_at))) >= later


def test_a_start_that_fails_keeps_the_old_data(demo, monkeypatch):
    before = demo.read_bytes()

    async def fail(*_):
        raise RuntimeError("Something went wrong.")

    with monkeypatch.context() as patch:
        patch.setattr(Week, "answer", fail)
        with pytest.raises(RuntimeError, match="went wrong"):
            make_sample_data(demo, ANCHOR)
    assert demo.read_bytes() == before
    make_sample_data(demo, ANCHOR)


def test_a_demo_that_was_cut_off_while_saving_can_start_again(demo, tmp_path):
    cut_off = tmp_path / "cut-off" / "demo.sqlite3"
    cut_off.parent.mkdir()
    with closing(sqlite3.connect(demo)) as database:
        # With almost no memory SQLite writes to the file long before the change is complete.
        database.execute("PRAGMA cache_size = 1")
        database.execute("BEGIN")
        database.execute("CREATE TABLE half_done AS SELECT * FROM audit_events")
        for end in ("", "-journal"):
            shutil.copy(f"{demo}{end}", f"{cut_off}{end}")
        database.rollback()
    make_sample_data(cut_off, ANCHOR)
    assert [file.name for file in cut_off.parent.iterdir()] == ["demo.sqlite3"]


def test_no_other_file_is_opened_or_changed(m2_store, tmp_path, monkeypatch):
    records, notes, empty = Path(m2_store.engine.url.database), tmp_path / "notes", tmp_path / "new"
    notes.write_text("My own notes")
    empty.touch()
    before = {file: file.read_bytes() for file in tmp_path.iterdir()}
    for file in (records, notes, empty):
        monkeypatch.setattr("sys.argv", ["demo_data", str(file)])
        with pytest.raises(SystemExit, match="left as it is"):
            main()
        monkeypatch.setenv("DATABASE_URL", address(file))
        with pytest.raises(ValueError, match="Nothing was opened"):
            demo_app()
    monkeypatch.setenv("DATABASE_URL", address(tmp_path / "missing"))
    with pytest.raises(ValueError, match="Nothing was opened"):
        demo_app()
    assert {file: file.read_bytes() for file in tmp_path.iterdir()} == before


def test_the_demo_shows_both_properties_and_never_uses_a_live_model(demo, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", address(demo))
    monkeypatch.setenv("JOURNEYOS_MODEL_MODE", "live")
    monkeypatch.setenv("JOURNEYOS_ENABLE_LIVE", "1")
    app = demo_app()
    with TestClient(app, base_url="http://127.0.0.1") as client:
        properties = client.get("/api/v1/properties").json()["items"]
        assert client.get("/api/v1/health").json()["live_model_enabled"] is False
    assert {item["name"] for item in properties} == {
        "Juniper Court (synthetic)",
        "Larkwick Hall (synthetic)",
    }
    assert isinstance(app.state.model_adapter, MockModelAdapter)
    # The app itself still knows only its one property.
    assert Settings().allowed_property_ids == (JUNIPER,)


def test_the_window_says_what_this_is(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr("sys.argv", ["demo_data", str(tmp_path / "demo.sqlite3")])
    main()
    said = capsys.readouterr().out
    assert "fresh sample data" in said
    assert "lost the next time you start this demo" in said
    assert "It expires in 15 minutes, at " in said
