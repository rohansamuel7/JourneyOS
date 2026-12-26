from inspect import iscoroutinefunction

import pytest
from app.api import activity, evaluations, health, leasing, maintenance, records
from app.config import Settings
from app.contracts.foundation import HealthResponse
from app.main import create_app
from fastapi import FastAPI
from fastapi.exceptions import ResponseValidationError
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    with TestClient(
        create_app(Settings(database_url="sqlite:///:memory:", seed_demo=False)),
        base_url="http://127.0.0.1",
    ) as client:
        yield client


def test_health_contract(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"
    assert response.json() == {
        "status": "ok",
        "service": "journeyos-api",
        "version": "0.1.0",
        "model_mode": "mock",
        "live_model_enabled": False,
    }


def test_health_rejects_unknown_query_without_echoing_it(client):
    response = client.get("/api/v1/health?unexpected=synthetic-private-input")
    assert response.status_code == 422
    assert "synthetic-private-input" not in response.text


def test_evaluation_endpoint_requires_valid_input_and_rejects_live_mode(client):
    for payload in ({}, {"event_id": "health:live", "scenario": "A", "mode": "LIVE"}):
        response = client.post(
            "/api/v1/evaluations", json=payload, headers={"Origin": "http://127.0.0.1:3000"}
        )
        assert response.status_code == 422
        assert response.json() == {"detail": "Invalid request."}
    assert client.get("/api/v1/evaluations").json()["total"] == 0


def test_external_host_is_rejected(client):
    assert client.get("/api/v1/health", headers={"host": "external.invalid"}).status_code == 400


def test_external_origin_is_rejected(client):
    response = client.get("/api/v1/health", headers={"origin": "https://external.invalid"})
    assert response.status_code == 403


def test_allowed_frontend_origin_receives_cors_header(client):
    origin = "http://127.0.0.1:3000"
    response = client.get("/api/v1/health", headers={"origin": origin})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


def test_fastapi_validates_response_contract():
    application = FastAPI()

    @application.get("/broken", response_model=HealthResponse)
    def broken_response():
        return {"status": "unverified", "live_model_enabled": True}

    with TestClient(application) as client, pytest.raises(ResponseValidationError):
        client.get("/broken")


@pytest.mark.parametrize("failing_resource", ["client", "ledger"])
def test_shutdown_closes_store_even_if_adapter_cleanup_fails(monkeypatch, failing_resource):
    from types import SimpleNamespace

    import app.main as main

    closed = []

    async def close_client():
        closed.append("client")
        if failing_resource == "client":
            raise RuntimeError("Synthetic client cleanup failure")

    def close_ledger():
        closed.append("ledger")
        if failing_resource == "ledger":
            raise RuntimeError("Synthetic ledger cleanup failure")

    adapter = SimpleNamespace(
        client=SimpleNamespace(close=close_client), ledger=SimpleNamespace(close=close_ledger)
    )
    monkeypatch.setattr(main, "create_model_adapter", lambda settings: adapter)
    application = create_app(
        Settings(
            database_url="sqlite:///:memory:", seed_demo=False, model_mode="live", enable_live=True
        )
    )
    original_close = application.state.store.close

    def close_store():
        closed.append("store")
        original_close()

    monkeypatch.setattr(application.state.store, "close", close_store)
    with pytest.raises(RuntimeError, match="Synthetic .* cleanup failure"):
        with TestClient(application, base_url="http://127.0.0.1"):
            pass
    assert closed == ["client", "ledger", "store"]


def test_no_request_can_hold_up_the_others():
    """An async function does its database work in the one thread that answers everybody."""
    parts = (activity, evaluations, health, leasing, maintenance, records)
    routes = [route for part in parts for route in part.router.routes]
    assert routes and not [route.path for route in routes if iscoroutinefunction(route.endpoint)]
