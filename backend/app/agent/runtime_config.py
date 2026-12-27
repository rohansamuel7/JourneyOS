"""Backend-only activation; mock startup never reads provider credentials."""

import os
from pathlib import Path

from app.agent.model import MockModelAdapter


def create_model_adapter(settings):
    if settings.model_mode == "mock":
        return MockModelAdapter()
    if not settings.enable_live:
        raise ValueError("Live execution is disabled without explicit activation.")
    from datetime import UTC, datetime

    from httpx2 import Limits
    from openai import AsyncOpenAI, DefaultAsyncHttpxClient

    from app.agent.live_adapter import LiveModelAdapter
    from app.agent.spending import SpendingLedger, check_pricing

    check_pricing(settings.model_name, datetime.now(UTC).date())
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        raise ValueError("Backend OPENAI_API_KEY is required for explicit live mode.")
    ledger_path = Path(__file__).resolve().parents[2] / "data" / "ai-spending.sqlite3"
    ledger = SpendingLedger(ledger_path)
    try:
        client = AsyncOpenAI(
            api_key=key,
            base_url="https://api.openai.com/v1",
            max_retries=0,
            timeout=20,
            # Each save has its own event loop, and an open connection can't move to the next one.
            http_client=DefaultAsyncHttpxClient(limits=Limits(max_keepalive_connections=0)),
        )
    except Exception:
        ledger.close()
        raise
    return LiveModelAdapter(model=settings.model_name, ledger=ledger, client=client)
