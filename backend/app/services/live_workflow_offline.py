import json
from types import SimpleNamespace

from app.seed_ids import fixture_id


class OfflineLedger:
    def reserve(self, *args):
        return "offline-reservation"

    def settle(self, *args):
        return {"estimated_cost_nano_usd": 1000}


class OfflineResponses:
    """Explicitly simulated SDK responses for offline comparison, never provider output."""

    def __init__(
        self, concern=None, *, no_inventory=False, unsafe_reply=False, category_override=None
    ):
        self.responses = self
        self.concern, self.no_inventory, self.unsafe_reply = concern, no_inventory, unsafe_reply
        self.category_override = category_override
        self.calls = []

    def with_options(self, **options):
        assert options == {"max_retries": 0}
        return self

    async def create(self, **payload):
        self.calls.append(payload)
        data = json.loads(payload["input"][0]["content"])
        leasing = data["workflow"] == "LEASING"
        if len(self.calls) == 1 and not self.no_inventory:
            name = "request_validated_offer" if leasing else "get_work_order_context"
            args = (
                {
                    "apartment_id": data["context"].get("requested_apartment_id")
                    or fixture_id("apartment:102"),
                    "concern": self.concern,
                }
                if leasing
                else {}
            )
            output = [
                SimpleNamespace(
                    type="function_call", call_id="offline-1", name=name, arguments=json.dumps(args)
                )
            ]
            text = ""
        else:
            output = []
            if leasing:
                facts = json.loads(payload["input"][-1]["output"]) if not self.no_inventory else {}
                decision = {
                    "intent": self.concern,
                    "apartment_id": facts.get("apartment_id"),
                    "rent_cents": facts.get("rent_cents"),
                    "reply_text": "Thanks for sharing your concern. "
                    + facts.get("canonical_reply", "No eligible alternative."),
                    "decision_summary": (
                        "Compared saved requirements with validated apartment facts."
                    ),
                }
            else:
                decision = {
                    "category": self.category_override
                    or data["context"]["policy_classification"]["category"],
                    "issue_details": "A reported fixture problem needs attention.",
                    "reply_text": (
                        self.unsafe_reply
                        if isinstance(self.unsafe_reply, str)
                        else "Everything has been repaired."
                    )
                    if self.unsafe_reply
                    else "Thank you for explaining the issue.",
                    "decision_summary": (
                        "Read the saved case and retained deterministic safety policy."
                    ),
                }
            text = json.dumps(decision)
        return SimpleNamespace(
            status="completed",
            output=output,
            output_text=text,
            usage=SimpleNamespace(input_tokens=150, output_tokens=80),
        )
