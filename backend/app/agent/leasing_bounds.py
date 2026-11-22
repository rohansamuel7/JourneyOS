import json
import time

from app.services.errors import DomainError


class LeasingBudget:
    """Fixed M3 workflow shares the approved bounds; it has no retries or tool loop."""

    def __init__(self):
        self.started = time.monotonic()
        self.model_calls = self.tool_calls = self.mutating_calls = self.reserved_tokens = 0

    def remaining(self) -> float:
        remaining = 60 - (time.monotonic() - self.started)
        if remaining <= 0:
            raise DomainError("RUN_TIMEOUT", "Leasing execution deadline exhausted.", 409)
        return remaining

    def tool(self, *, mutating=False):
        self.remaining()
        self.tool_calls += 1
        self.mutating_calls += int(mutating)
        if self.tool_calls > 8 or self.mutating_calls > 3:
            raise DomainError("TOOL_LIMIT", "Leasing tool limit reached.")

    def reserve_model(self, payload: dict) -> float:
        remaining = self.remaining()
        size = len(json.dumps(payload, ensure_ascii=False).encode("utf-8"))
        # One token per UTF-8 byte plus fixed schema/system overhead is conservative.
        self.model_calls += 1
        self.reserved_tokens += size + 1024 + 1000
        if size > 20480 or self.model_calls > 3 or self.reserved_tokens > 12000:
            raise DomainError("MODEL_BUDGET", "Leasing model budget reached.")
        return min(20, remaining)

    def snapshot(self):
        return {
            "model_calls": self.model_calls,
            "tool_calls": self.tool_calls,
            "mutating_calls": self.mutating_calls,
            "reserved_tokens": self.reserved_tokens,
            "max_model_calls": 3,
            "max_tool_calls": 8,
            "max_mutating_calls": 3,
            "timeout_seconds": 60,
            "model_timeout_seconds": 20,
            "max_context_bytes": 20480,
            "max_output_tokens": 1000,
            "max_reserved_tokens": 12000,
            "retries": 0,
        }
