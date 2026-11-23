import asyncio
import json
from types import SimpleNamespace

import httpx2
import pytest
from app.agent.leasing_bounds import LeasingBudget
from app.agent.live_adapter import LiveAdapterError, LiveModelAdapter
from app.agent.live_tools import LiveTool
from app.contracts.foundation import StrictContract
from openai import AuthenticationError, RateLimitError


class Arguments(StrictContract):
    apartment_id: str


class Decision(StrictContract):
    intent: str
    reply_text: str


class Ledger:
    def __init__(self):
        self.reservations, self.settlements = [], []

    def reserve(self, *args):
        self.reservations.append(args)
        return str(len(self.reservations))

    def settle(self, *args):
        self.settlements.append(args)
        return {"estimated_cost_nano_usd": 10000}


class Client:
    def __init__(self, responses):
        self.responses = self
        self.outputs, self.calls, self.options = iter(responses), [], None

    def with_options(self, **options):
        self.options = options
        return self

    async def create(self, **payload):
        self.calls.append(payload)
        response = next(self.outputs)
        if isinstance(response, Exception):
            raise response
        return response


def response(*, calls=None, usage=True, text=None):
    return SimpleNamespace(
        status="completed",
        output=calls or [],
        output_text=text or json.dumps({"intent": "pricing", "reply_text": "Recorded facts."}),
        usage=SimpleNamespace(input_tokens=100, output_tokens=20) if usage else None,
    )


def execute(client, ledger, *, tools=None, budget=None):
    return asyncio.run(
        LiveModelAdapter(model="gpt-6.1-terra", ledger=ledger, client=client).execute(
            workflow="LEASING",
            message="Too expensive",
            context={"budget_cents": 175000},
            budget=budget or LeasingBudget(),
            tools=tools or [],
            result_schema=Decision,
            run_id="test-run",
        )
    )


def call(name="find_available_apartments", arguments='{"apartment_id":"known"}'):
    return SimpleNamespace(type="function_call", call_id="call-1", name=name, arguments=arguments)


def test_responses_tools_and_structured_decision_are_grounded_and_bounded():
    client, ledger, seen, budget = (
        Client([response(calls=[call()]), response()]),
        Ledger(),
        [],
        LeasingBudget(),
    )
    tools = [
        LiveTool(
            "find_available_apartments",
            "Validated alternatives",
            Arguments,
            lambda args: seen.append(args.apartment_id) or {"eligible": ["known"]},
        )
    ]
    result = execute(client, ledger, tools=tools, budget=budget)
    assert result.payload.intent == "pricing" and seen == ["known"]
    assert len(client.calls) == budget.model_calls == 2 and budget.tool_calls == 1
    assert client.options == {"max_retries": 0}
    assert all(not item["store"] and not item["parallel_tool_calls"] for item in client.calls)
    assert client.calls[0]["tools"][0]["strict"]
    assert client.calls[0]["text"]["format"]["strict"]
    assert client.calls[1]["input"][-1]["type"] == "function_call_output"
    assert result.usage["actual_usage"] == {"input_tokens": 200, "output_tokens": 40}
    assert result.usage["estimated_cost_usd"] == "0.00002"
    assert len(ledger.reservations) == len(ledger.settlements) == 2
    assert result.tool_events[0]["result"] == {"eligible": ["known"]}


@pytest.mark.parametrize(
    "output,code",
    [
        (response(usage=False), "USAGE_UNAVAILABLE"),
        (
            response(text='{"intent":"pricing","reply_text":"copy","unexpected":true}'),
            "MODEL_INVALID",
        ),
        (response(calls=[call(name="arbitrary_sql")]), "TOOL_DENIED"),
        (TimeoutError("private diagnostic"), "MODEL_TIMEOUT"),
        (RuntimeError("private diagnostic"), "MODEL_UNAVAILABLE"),
    ],
)
def test_failures_are_redacted_and_unknown_usage_keeps_reservation(output, code):
    client, ledger = Client([output]), Ledger()
    with pytest.raises(LiveAdapterError) as failure:
        execute(client, ledger)
    assert failure.value.code == code and "private diagnostic" not in str(failure.value)
    assert len(ledger.reservations) == 1
    if code in {"USAGE_UNAVAILABLE", "MODEL_TIMEOUT", "MODEL_UNAVAILABLE"}:
        assert not ledger.settlements
        assert failure.value.usage["estimated_cost_usd"] is None
        assert failure.value.usage["actual_usage"] is None
        assert not failure.value.usage["usage_complete"]


def test_invalid_tool_arguments_never_invoke_handler_and_count_attempt():
    seen, budget = [], LeasingBudget()
    client = Client([response(calls=[call(arguments='{"apartment_id":3}')])])
    with pytest.raises(LiveAdapterError) as failure:
        execute(
            client,
            Ledger(),
            budget=budget,
            tools=[
                LiveTool(
                    "find_available_apartments",
                    "Scoped alternatives",
                    Arguments,
                    lambda args: seen.append(args),
                )
            ],
        )
    assert failure.value.code == "INVALID_TOOL_ARGUMENTS" and not seen and budget.tool_calls == 1


def test_third_response_is_last_and_oversized_context_never_reaches_transport():
    client, ledger, budget = (
        Client([response(calls=[call()]) for _ in range(3)]),
        Ledger(),
        LeasingBudget(),
    )
    tool = LiveTool("find_available_apartments", "Scoped alternatives", Arguments, lambda args: {})
    with pytest.raises(LiveAdapterError) as failure:
        execute(client, ledger, tools=[tool], budget=budget)
    assert failure.value.code == "MODEL_BUDGET" and len(client.calls) == 3
    client, ledger = Client([]), Ledger()
    with pytest.raises(LiveAdapterError, match="AI execution"):
        asyncio.run(
            LiveModelAdapter(model="gpt-6.1-terra", ledger=ledger, client=client).execute(
                workflow="LEASING",
                message="x" * 21000,
                context={},
                budget=LeasingBudget(),
                tools=[],
                result_schema=Decision,
                run_id="oversize",
            )
        )
    assert not client.calls and not ledger.reservations


@pytest.mark.parametrize(
    "exception_type,status,code",
    [
        (AuthenticationError, 401, "MODEL_AUTHENTICATION"),
        (RateLimitError, 429, "MODEL_RATE_LIMIT"),
    ],
)
def test_sdk_errors_are_safe_and_do_not_retry(exception_type, status, code):
    error = exception_type(
        "private provider diagnostic",
        response=httpx2.Response(
            status, request=httpx2.Request("POST", "https://api.openai.com/v1/responses")
        ),
        body=None,
    )
    client, ledger = Client([error]), Ledger()
    with pytest.raises(LiveAdapterError) as failure:
        execute(client, ledger)
    assert failure.value.code == code
    assert "private provider diagnostic" not in str(failure.value)
    assert len(client.calls) == 1 and not ledger.settlements


def test_parallel_calls_and_exhausted_mutation_budget_never_invoke_tools():
    seen = []
    tool = LiveTool(
        "find_available_apartments",
        "Scoped action",
        Arguments,
        lambda args: seen.append(args),
        mutating=True,
    )
    with pytest.raises(LiveAdapterError) as failure:
        execute(Client([response(calls=[call(), call()])]), Ledger(), tools=[tool])
    assert failure.value.code == "PARALLEL_TOOLS_DENIED" and not seen
    budget = LeasingBudget()
    budget.mutating_calls = 3
    with pytest.raises(LiveAdapterError) as failure:
        execute(Client([response(calls=[call()])]), Ledger(), tools=[tool], budget=budget)
    assert failure.value.code == "TOOL_LIMIT" and not seen
