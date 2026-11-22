import pytest
from app.config import Settings
from app.contracts.foundation import HealthResponse, MockModelRequest, MockModelResponse
from pydantic import ValidationError


def test_valid_contracts():
    assert MockModelRequest(message="Synthetic report").message == "Synthetic report"
    assert HealthResponse().live_model_enabled is False


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"message": 12},
        {"message": " "},
        {"message": "x", "grant_access": True},
        {"message": "x" * 4001},
    ],
)
def test_invalid_request_contracts(payload):
    with pytest.raises(ValidationError):
        MockModelRequest.model_validate(payload)


@pytest.mark.parametrize(
    "payload",
    [
        {"live_model_enabled": True},
        {"live_model_enabled": 0},
        {"live_model_enabled": "false"},
        {"status": "failed"},
        {"extra": "value"},
    ],
)
def test_invalid_health_responses(payload):
    with pytest.raises(ValidationError):
        HealthResponse.model_validate(payload)


def test_invalid_model_response_cannot_claim_recovery():
    with pytest.raises(ValidationError):
        MockModelResponse(intent="recovered", decision_summary="Claim", reply_text="Done")


@pytest.mark.parametrize(
    "origin",
    [
        "https://external.invalid",
        "http://127.0.0.1:3000/path",
        "http://localhost:3000?setting=value",
        "http://127.0.0.1:notaport",
        "http://127.0.0.1:99999",
        "http://127.0.0.1:0",
    ],
)
def test_configuration_rejects_non_origin_urls(origin):
    with pytest.raises(ValueError):
        Settings(frontend_origin=origin)


def test_environment_cannot_enable_live_mode(monkeypatch):
    monkeypatch.setenv("JOURNEYOS_MODEL_MODE", "live")
    with pytest.raises(ValueError, match="disabled"):
        Settings.from_environment()
