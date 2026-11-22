from datetime import UTC, datetime

import httpx2
import pytest
from app.repositories.store import DataStore
from app.seed_ids import fixture_id

ANCHOR = datetime(2030, 1, 15, 11, tzinfo=UTC)
PROPERTY_IDS = (fixture_id("property:juniper"),)


@pytest.fixture
def m2_store(tmp_path):
    store = DataStore("sqlite:///" + (tmp_path / "m2.sqlite3").as_posix())
    store.initialize()
    store.seed(PROPERTY_IDS, ANCHOR)
    try:
        yield store
    finally:
        store.close()


@pytest.fixture(autouse=True)
def no_live_model_requests(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    def deny_request(*args, **kwargs):
        raise AssertionError("Live model transport is forbidden during M1 tests.")

    async def deny_async_request(*args, **kwargs):
        raise AssertionError("Live model transport is forbidden during M1 tests.")

    # Block real HTTP transports while allowing Starlette's in-process transport.
    monkeypatch.setattr(httpx2.HTTPTransport, "handle_request", deny_request)
    monkeypatch.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", deny_async_request)
