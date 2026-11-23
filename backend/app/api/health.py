from typing import Literal

from fastapi import APIRouter, HTTPException, Request

from app.contracts.foundation import HealthResponse, StrictContract

router = APIRouter(prefix="/api/v1", tags=["foundation"])


class AIStatusResponse(StrictContract):
    mode: Literal["mock", "live"]
    model: str
    activation: Literal["BACKEND_CONFIGURATION_ONLY"]
    spending_limit_usd: str
    max_model_requests: int
    max_tool_attempts: int
    max_mutating_attempts: int
    spending: dict | None


@router.get("/health", response_model=HealthResponse)
def get_health(request: Request) -> HealthResponse:
    if request.query_params:
        raise HTTPException(status_code=422, detail="Health accepts no query parameters.")
    mode = request.app.state.settings.model_mode
    return HealthResponse(model_mode=mode, live_model_enabled=mode == "live")


@router.get("/ai-status", response_model=AIStatusResponse)
def ai_status(request: Request):
    if request.query_params:
        raise HTTPException(status_code=422, detail="AI status accepts no query parameters.")
    settings = request.app.state.settings
    adapter = request.app.state.model_adapter
    return {
        "mode": settings.model_mode,
        "model": settings.model_name,
        "activation": "BACKEND_CONFIGURATION_ONLY",
        "spending_limit_usd": "1.00",
        "max_model_requests": 3,
        "max_tool_attempts": 8,
        "max_mutating_attempts": 3,
        "spending": adapter.ledger.snapshot() if hasattr(adapter, "ledger") else None,
    }
