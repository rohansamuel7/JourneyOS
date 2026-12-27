import asyncio
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import httpx2
import pytest
from app.agent.runtime_config import create_model_adapter
from app.config import Settings
from test_live_adapter import Ledger, execute

send_request = httpx2.AsyncHTTPTransport.handle_async_request


class StandInProvider(BaseHTTPRequestHandler):
    # HTTP/1.1 keeps the connection open for the next request, as the real provider does.
    protocol_version = "HTTP/1.1"

    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"]))
        text = json.dumps({"intent": "pricing", "reply_text": "Recorded facts."})
        body = json.dumps(
            {
                "status": "completed",
                "output": [{"type": "message", "content": [{"type": "output_text", "text": text}]}],
                "usage": {"input_tokens": 100, "output_tokens": 20},
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def test_mock_factory_never_reads_credentials(monkeypatch):
    def forbid_lookup(*args, **kwargs):
        raise AssertionError("Mock startup must not inspect credentials")

    monkeypatch.setattr("app.agent.runtime_config.os.environ.get", forbid_lookup)
    assert (
        create_model_adapter(Settings()).respond({"message": "Synthetic report"}).intent
        == "needs_review"
    )


def test_live_configuration_requires_backend_activation(monkeypatch):
    monkeypatch.setenv("JOURNEYOS_MODEL_MODE", "live")
    monkeypatch.delenv("JOURNEYOS_ENABLE_LIVE", raising=False)
    with pytest.raises(ValueError, match="disabled"):
        Settings.from_environment()
    monkeypatch.setenv("JOURNEYOS_ENABLE_LIVE", "1")
    settings = Settings.from_environment()
    assert settings.model_mode == "live" and settings.enable_live
    # Pricing expiry has its own fixed-clock tests; exercise the missing-key gate here.
    monkeypatch.setattr("app.agent.spending.check_pricing", lambda *_: None)
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        create_model_adapter(settings)


def test_unpriced_model_fails_closed():
    with pytest.raises(ValueError, match="pricing"):
        Settings(model_name="unverified-model")


def test_ai_status_exposes_configuration_without_credentials(maintenance_api):
    client, _, _ = maintenance_api
    status = client.get("/api/v1/ai-status").json()
    assert status["mode"] == "mock"
    assert status["model"] == "gpt-6.1-terra"
    assert status["spending_limit_usd"] == "1.00"
    assert status["max_model_requests"] == 3 and status["max_tool_attempts"] == 8
    assert status["max_mutating_attempts"] == 3
    assert status["spending"] is None
    assert "key" not in str(status).lower()
    assert client.get("/api/v1/health").json()["live_model_enabled"] is False


def test_failed_live_client_initialization_closes_spending_ledger(monkeypatch):
    class Ledger:
        closed = False

        def close(self):
            self.closed = True

    ledger = Ledger()

    def fail_client(**kwargs):
        raise ValueError("Client could not initialize.")

    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-test-credential")
    monkeypatch.setattr("app.agent.spending.check_pricing", lambda *_: None)
    monkeypatch.setattr("app.agent.spending.SpendingLedger", lambda _path: ledger)
    monkeypatch.setattr("openai.AsyncOpenAI", fail_client)
    with pytest.raises(ValueError, match="Client could not initialize"):
        create_model_adapter(Settings(model_mode="live", enable_live=True))
    assert ledger.closed


def test_live_client_answers_every_save_in_its_own_event_loop(monkeypatch):
    server = ThreadingHTTPServer(("127.0.0.1", 0), StandInProvider)

    async def allow_only_the_stand_in(transport, request):
        assert (request.url.host, request.url.port) == server.server_address
        return await send_request(transport, request)

    monkeypatch.setattr(httpx2.AsyncHTTPTransport, "handle_async_request", allow_only_the_stand_in)
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-test-credential")
    monkeypatch.setattr("app.agent.spending.check_pricing", lambda *_: None)
    monkeypatch.setattr("app.agent.spending.SpendingLedger", lambda _path: Ledger())
    adapter = create_model_adapter(Settings(model_mode="live", enable_live=True))
    adapter.client.base_url = f"http://127.0.0.1:{server.server_port}/v1"
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        # execute() starts a new event loop each time, exactly like the saving routes.
        answers = [execute(adapter.client, adapter.ledger).payload.intent for _ in range(3)]
        assert answers == ["pricing"] * 3
    finally:
        asyncio.run(adapter.client.close())
        server.shutdown()
        server.server_close()
