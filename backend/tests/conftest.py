import httpx2
import pytest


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
