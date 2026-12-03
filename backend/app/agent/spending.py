"""Persistent reservations shared by all live workflows and evaluation stores."""

from datetime import UTC, date, datetime
from pathlib import Path
from uuid import uuid4

from sqlalchemy import inspect, text

from app.repositories.database import create_sqlite_engine
from app.services.errors import DomainError

MODEL = "gpt-6.1-terra"
PRICING_VERIFIED_ON = date(2026, 11, 23)
PRICING_VALID_UNTIL = date(2026, 11, 30)
INPUT_NANO_USD = 1000
OUTPUT_NANO_USD = 5000
MAX_SPEND_NANO_USD = 1_000_000_000


def positive_integer(value):
    return type(value) is int and value > 0


def check_pricing(model, today):
    if model != MODEL or not PRICING_VERIFIED_ON <= today < PRICING_VALID_UNTIL:
        raise DomainError("PRICING_UNVERIFIED", "Model pricing requires verification.", 409)


class SpendingLedger:
    def __init__(self, path, *, cap_nano_usd=MAX_SPEND_NANO_USD, max_calls=20, clock=None):
        if not positive_integer(cap_nano_usd) or cap_nano_usd > MAX_SPEND_NANO_USD:
            raise ValueError("Spending limit must be positive and at most one USD.")
        if not positive_integer(max_calls) or max_calls > 20:
            raise ValueError("Live call limit must be between one and twenty.")
        self.clock = clock or (lambda: datetime.now(UTC))
        path = Path(path).resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        self.engine = create_sqlite_engine("sqlite:///" + path.as_posix())
        try:
            with self.engine.execution_options(sqlite_write=True).begin() as connection:
                tables = set(inspect(connection).get_table_names())
                if tables and tables != {"spending_limit", "spending_calls"}:
                    raise ValueError("Spending ledger identity is invalid.")
                connection.exec_driver_sql(
                    "CREATE TABLE IF NOT EXISTS spending_limit ("
                    "id INTEGER PRIMARY KEY CHECK(id=1),"
                    "schema_version INTEGER CHECK(schema_version=1),"
                    "cap INTEGER NOT NULL, max_calls INTEGER NOT NULL, blocked INTEGER NOT NULL)"
                )
                connection.exec_driver_sql(
                    "CREATE TABLE IF NOT EXISTS spending_calls ("
                    "id TEXT PRIMARY KEY, run_id TEXT NOT NULL, model TEXT NOT NULL,"
                    "input_reserved INTEGER NOT NULL, output_reserved INTEGER NOT NULL,"
                    "reserved_cost INTEGER NOT NULL, input_actual INTEGER, output_actual INTEGER,"
                    "actual_cost INTEGER, started_at TEXT NOT NULL)"
                )
                connection.execute(
                    text("INSERT OR IGNORE INTO spending_limit VALUES (1,1,:cap,:calls,0)"),
                    {"cap": cap_nano_usd, "calls": max_calls},
                )
                # Reopening or changing environment settings cannot replenish this budget.
                connection.execute(
                    text(
                        "UPDATE spending_limit SET cap=min(cap,:cap),"
                        "max_calls=min(max_calls,:calls)"
                    ),
                    {"cap": cap_nano_usd, "calls": max_calls},
                )
        except Exception:
            self.engine.dispose()
            raise

    def reserve(self, run_id, model, input_tokens, output_tokens):
        check_pricing(model, self.clock().date())
        if not isinstance(run_id, str) or not run_id or len(run_id) > 100:
            raise DomainError("INVALID_RESERVATION", "A bounded run identifier is required.")
        if not (
            positive_integer(input_tokens)
            and input_tokens <= 21504
            and positive_integer(output_tokens)
            and output_tokens <= 1000
        ):
            raise DomainError("INVALID_RESERVATION", "Token reservation is invalid.")
        cost = input_tokens * INPUT_NANO_USD + output_tokens * OUTPUT_NANO_USD
        identifier = str(uuid4())
        with self.engine.execution_options(sqlite_write=True).begin() as connection:
            state = self._snapshot(connection)
            if state["blocked"] or state["calls"] >= state["max_calls"]:
                raise DomainError("SPENDING_LIMIT", "Live request limit reached.", 409)
            if state["committed_nano_usd"] + cost > state["cap_nano_usd"]:
                raise DomainError("SPENDING_LIMIT", "Application spending limit reached.", 409)
            connection.execute(
                text(
                    "INSERT INTO spending_calls (id,run_id,model,input_reserved,output_reserved,"
                    "reserved_cost,started_at) VALUES (:id,:run,:model,:input,:output,:cost,:at)"
                ),
                {
                    "id": identifier,
                    "run": run_id,
                    "model": model,
                    "input": input_tokens,
                    "output": output_tokens,
                    "cost": cost,
                    "at": self.clock().isoformat(),
                },
            )
        return identifier

    def settle(self, reservation_id, input_tokens, output_tokens):
        if (
            type(input_tokens) is not int
            or type(output_tokens) is not int
            or input_tokens < 0
            or output_tokens < 0
        ):
            raise DomainError("USAGE_UNVERIFIED", "Provider usage could not be verified.")
        exceeded = False
        with self.engine.execution_options(sqlite_write=True).begin() as connection:
            row = (
                connection.execute(
                    text("SELECT * FROM spending_calls WHERE id=:id"), {"id": reservation_id}
                )
                .mappings()
                .first()
            )
            if row is None:
                raise DomainError("USAGE_UNVERIFIED", "Reservation was not found.")
            if row["actual_cost"] is not None:
                if (row["input_actual"], row["output_actual"]) != (input_tokens, output_tokens):
                    raise DomainError("USAGE_UNVERIFIED", "Saved usage cannot change.")
            else:
                exceeded = (
                    input_tokens > row["input_reserved"] or output_tokens > row["output_reserved"]
                )
                cost = input_tokens * INPUT_NANO_USD + output_tokens * OUTPUT_NANO_USD
                connection.execute(
                    text(
                        "UPDATE spending_calls SET input_actual=:input,output_actual=:output,"
                        "actual_cost=:cost WHERE id=:id"
                    ),
                    {
                        "id": reservation_id,
                        "input": input_tokens,
                        "output": output_tokens,
                        "cost": cost,
                    },
                )
                if exceeded:
                    connection.exec_driver_sql("UPDATE spending_limit SET blocked=1")
            result = {
                "reservation_id": reservation_id,
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "estimated_cost_nano_usd": input_tokens * INPUT_NANO_USD
                + output_tokens * OUTPUT_NANO_USD,
            }
        if exceeded:
            failure = DomainError(
                "USAGE_EXCEEDED_RESERVATION", "Usage exceeded its reservation; live calls blocked."
            )
            failure.settlement = result
            raise failure
        return result

    @staticmethod
    def _snapshot(connection):
        limit = connection.execute(text("SELECT * FROM spending_limit WHERE id=1")).mappings().one()
        totals = (
            connection.execute(
                text(
                    "SELECT count(*) AS calls,"
                    "coalesce(sum(coalesce(actual_cost,reserved_cost)),0) AS committed,"
                    "coalesce(sum(CASE WHEN actual_cost IS NULL THEN reserved_cost ELSE 0 END),0)"
                    " AS reserved,"
                    "coalesce(sum(actual_cost),0) AS actual FROM spending_calls"
                )
            )
            .mappings()
            .one()
        )
        return {
            "cap_nano_usd": limit["cap"],
            "max_calls": limit["max_calls"],
            "blocked": bool(limit["blocked"]),
            "calls": totals["calls"],
            "committed_nano_usd": totals["committed"],
            "unresolved_reserved_nano_usd": totals["reserved"],
            "estimated_cost_nano_usd": totals["actual"],
        }

    def snapshot(self):
        with self.engine.begin() as connection:
            return self._snapshot(connection)

    def close(self):
        self.engine.dispose()
