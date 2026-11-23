from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from threading import Barrier

import pytest
from app.agent.spending import MODEL, SpendingLedger
from app.services.errors import DomainError

NOW = datetime(2026, 11, 23, tzinfo=UTC)


def ledger(path, **kwargs):
    return SpendingLedger(path, clock=lambda: NOW, **kwargs)


def test_reservation_and_actual_usage_are_integer_costs_and_survive_restart(tmp_path):
    path = tmp_path / "spending.sqlite3"
    first = ledger(path)
    reservation = first.reserve("run:1", MODEL, 4000, 1000)
    assert first.snapshot()["committed_nano_usd"] == 9_000_000
    actual = first.settle(reservation, 100, 20)
    assert actual["estimated_cost_nano_usd"] == 200_000
    assert first.settle(reservation, 100, 20) == actual
    with pytest.raises(DomainError, match="cannot change"):
        first.settle(reservation, 101, 20)
    first.close()
    reopened = ledger(path)
    try:
        saved = reopened.snapshot()
        assert saved["calls"] == 1 and saved["estimated_cost_nano_usd"] == 200_000
        assert saved["unresolved_reserved_nano_usd"] == 0
    finally:
        reopened.close()


def test_unknown_usage_keeps_reservation_and_cap_cannot_reset(tmp_path):
    path = tmp_path / "spending.sqlite3"
    first = ledger(path, cap_nano_usd=10_000_000)
    first.reserve("timeout", MODEL, 4000, 1000)
    with pytest.raises(DomainError, match="spending limit"):
        first.reserve("another", MODEL, 4000, 1000)
    assert first.snapshot()["unresolved_reserved_nano_usd"] == 9_000_000
    first.close()
    reopened = ledger(path)
    try:
        assert reopened.snapshot()["cap_nano_usd"] == 10_000_000
        with pytest.raises(DomainError):
            reopened.reserve("cannot-reset", MODEL, 4000, 1000)
    finally:
        reopened.close()


def test_concurrent_reservations_cannot_overspend(tmp_path):
    path = tmp_path / "spending.sqlite3"
    first = ledger(path, cap_nano_usd=10_000_000)
    second = ledger(path)
    barrier = Barrier(2)

    def reserve(source):
        barrier.wait(timeout=5)
        try:
            source.reserve("concurrent", MODEL, 4000, 1000)
            return "reserved"
        except DomainError as error:
            return error.code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            assert sorted(pool.map(reserve, [first, second])) == ["SPENDING_LIMIT", "reserved"]
        assert first.snapshot()["calls"] == 1
    finally:
        first.close()
        second.close()


def test_settled_calls_still_count_toward_call_limit(tmp_path):
    source = ledger(tmp_path / "spending.sqlite3", max_calls=1)
    try:
        identifier = source.reserve("call:1", MODEL, 100, 100)
        source.settle(identifier, 0, 0)
        with pytest.raises(DomainError, match="request limit"):
            source.reserve("call:2", MODEL, 100, 100)
    finally:
        source.close()


@pytest.mark.parametrize(
    "model,input_tokens,output_tokens",
    [
        ("unknown", 100, 100),
        (MODEL, True, 100),
        (MODEL, 0, 100),
        (MODEL, 21505, 100),
        (MODEL, 100, 1001),
        (MODEL, 100, -1),
    ],
)
def test_unpriced_or_unbounded_request_is_rejected(tmp_path, model, input_tokens, output_tokens):
    source = ledger(tmp_path / "spending.sqlite3")
    try:
        with pytest.raises(DomainError):
            source.reserve("invalid", model, input_tokens, output_tokens)
        assert source.snapshot()["calls"] == 0
    finally:
        source.close()


def test_expired_pricing_fails_closed(tmp_path):
    source = SpendingLedger(
        tmp_path / "spending.sqlite3", clock=lambda: datetime(2026, 11, 30, tzinfo=UTC)
    )
    try:
        with pytest.raises(DomainError, match="pricing requires verification"):
            source.reserve("expired", MODEL, 100, 100)
        assert source.snapshot()["calls"] == 0
    finally:
        source.close()


def test_usage_exceeding_reservation_blocks_further_calls(tmp_path):
    source = ledger(tmp_path / "spending.sqlite3")
    try:
        identifier = source.reserve("run", MODEL, 100, 100)
        with pytest.raises(DomainError, match="exceeded its reservation"):
            source.settle(identifier, 101, 100)
        assert source.snapshot()["blocked"]
        with pytest.raises(DomainError, match="request limit"):
            source.reserve("later", MODEL, 100, 100)
    finally:
        source.close()


@pytest.mark.parametrize("input_tokens,output_tokens", [(None, 0), (10, None), (-1, 0), (True, 0)])
def test_invalid_usage_never_releases_unknown_reservation(tmp_path, input_tokens, output_tokens):
    source = ledger(tmp_path / "spending.sqlite3")
    try:
        identifier = source.reserve("unknown", MODEL, 100, 100)
        with pytest.raises(DomainError):
            source.settle(identifier, input_tokens, output_tokens)
        assert source.snapshot()["unresolved_reserved_nano_usd"] == 600_000
    finally:
        source.close()


@pytest.mark.parametrize("cap,calls", [(1_000_000_001, 20), (0, 20), (1000, 21), (1000, True)])
def test_configuration_cannot_raise_authorized_ceiling(tmp_path, cap, calls):
    with pytest.raises(ValueError):
        ledger(tmp_path / "spending.sqlite3", cap_nano_usd=cap, max_calls=calls)
