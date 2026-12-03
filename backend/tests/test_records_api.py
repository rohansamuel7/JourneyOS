from datetime import timedelta
from uuid import uuid4

import pytest
from app.config import Settings
from app.main import create_app
from app.models import Interaction, Property
from app.repositories.store import DataStore
from app.seed_ids import fixture_id
from app.services.errors import DomainError
from app.services.metrics import calculate_metrics
from conftest import ANCHOR, PROPERTY_IDS
from fastapi.testclient import TestClient
from sqlalchemy import select


@pytest.fixture
def api(m2_store):
    app = create_app(
        Settings(database_url=str(m2_store.engine.url)), clock=lambda: ANCHOR + timedelta(minutes=5)
    )
    with TestClient(app, base_url="http://127.0.0.1") as client:
        yield client


@pytest.mark.parametrize(
    "path,count",
    [
        ("properties", 1),
        ("apartments", 5),
        ("customers?kind=PROSPECT", 3),
        ("customers?kind=RESIDENT", 1),
        ("journeys", 6),
        ("work-orders", 3),
    ],
)
def test_read_endpoints_return_persisted_records(api, path, count):
    response = api.get("/api/v1/" + path)
    assert response.status_code == 200
    assert response.json()["total"] == count
    assert len(response.json()["items"]) == count


def test_pagination_filters_and_detail_timeline(api):
    page = api.get("/api/v1/journeys?workflow=LEASING&limit=1&offset=1").json()
    assert page["total"] == 3 and len(page["items"]) == 1 and page["has_more"]
    identifier = fixture_id("maintenance:3")
    detail = api.get(f"/api/v1/journeys/{identifier}").json()
    assert detail["journey"]["state"] == "IN_PROGRESS"
    assert detail["subject"]["kind"] == "RESIDENT"
    assert detail["work_order"]["status"] == "IN_PROGRESS"
    history = api.get(f"/api/v1/journeys/{identifier}/timeline").json()
    assert history["events"]["total"] == 6
    assert len(history["interactions"]["items"]) >= 3
    assert api.get("/api/v1/work-orders?status=IN_PROGRESS").json()["total"] == 1


def test_metrics_contract_matches_oracle(api):
    response = api.get(
        "/api/v1/metrics",
        params={"start": (ANCHOR - timedelta(hours=2)).isoformat(), "end": ANCHOR.isoformat()},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["scope"]["dataset_kind"] == "DEMO"
    assert [value["value"] for value in data["metrics"].values()] == [3, 50, 1.0, 2]
    assert data["start"].endswith("Z") and data["end"] == data["as_of"]


@pytest.mark.parametrize(
    "path",
    [
        "journeys?limit=101",
        "journeys?state=FAKE",
        "customers?kind=UNKNOWN",
        "metrics?dataset_kind=EVALUATION",
        "apartments?grant=all",
        "metrics?start=2030-01-16T00:00:00Z",
        "metrics?end=2031-01-01T00:00:00Z",
        "metrics?start=2030-01-01T00:00:00",
    ],
)
def test_invalid_queries_fail_closed(api, path):
    assert api.get("/api/v1/" + path).status_code == 422


def test_cross_property_scope_cannot_be_selected(api, m2_store):
    hidden = str(uuid4())
    with m2_store.session(write=True) as session:
        session.add(
            Property(
                id=hidden,
                dataset_id=m2_store.dataset_id,
                dataset_kind="DEMO",
                name="Hidden synthetic property",
            )
        )
    assert api.get("/api/v1/properties").json()["total"] == 1
    assert api.get("/api/v1/metrics", params={"property_id": hidden}).status_code == 403
    assert api.get("/api/v1/journeys", params={"property_id": hidden}).status_code == 403
    assert api.get(f"/api/v1/journeys/{uuid4()}").status_code == 404


def test_retrieval_does_not_mutate_persistent_history(api, m2_store):
    with m2_store.session() as session:
        before = session.scalars(select(Interaction.id)).all()
    for _ in range(2):
        assert (
            api.get(f"/api/v1/journeys/{fixture_id('maintenance:3')}/timeline").status_code == 200
        )
    with m2_store.session() as session:
        assert session.scalars(select(Interaction.id)).all() == before


def test_evaluation_database_never_changes_demo_metrics(api, tmp_path):
    before = api.get("/api/v1/metrics").json()["metrics"]
    evaluation = DataStore("sqlite:///" + (tmp_path / "isolated.sqlite3").as_posix())
    try:
        evaluation.initialize("EVALUATION")
        evaluation.seed(PROPERTY_IDS, ANCHOR)
        with evaluation.session() as session, pytest.raises(DomainError, match="normal demo"):
            calculate_metrics(
                session, evaluation.scope(PROPERTY_IDS), start=None, end=None, now=ANCHOR
            )
        assert api.get("/api/v1/metrics").json()["metrics"] == before
        with pytest.raises(ValueError, match="dataset kind"):
            with TestClient(create_app(Settings(database_url=str(evaluation.engine.url)))):
                pass
    finally:
        evaluation.close()


def test_pagination_rejects_offsets_outside_sqlite_integer_range(api):
    response = api.get("/api/v1/journeys", params={"offset": str(2**63)})
    assert response.status_code == 422
    assert response.json() == {"detail": "Invalid request."}
    maximum = api.get("/api/v1/journeys", params={"offset": str(2**63 - 1)})
    assert maximum.status_code == 200
    assert maximum.json()["items"] == []
