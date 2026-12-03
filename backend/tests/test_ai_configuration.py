import pytest
from app.agent.runtime_config import create_model_adapter
from app.config import Settings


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
