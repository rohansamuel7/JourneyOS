import math
import sqlite3

from sqlalchemy import Connection, Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.pool import StaticPool


def busy_timeout_ms(remaining_seconds: float | None = None) -> int:
    if remaining_seconds is None:
        return 5000
    if not math.isfinite(remaining_seconds):
        raise ValueError("Remaining time must be finite.")
    milliseconds = min(5000, math.floor(remaining_seconds * 1000))
    if milliseconds <= 0:
        raise TimeoutError("Database operation deadline exhausted.")
    return milliseconds


def create_sqlite_engine(
    database_url: str = "sqlite:///:memory:",
    remaining_seconds: float | None = None,
) -> Engine:
    url = make_url(database_url)
    if url.drivername not in {"sqlite", "sqlite+pysqlite"}:
        raise ValueError("Only local SQLite is supported.")
    timeout = busy_timeout_ms(remaining_seconds)
    options = {"poolclass": StaticPool} if url.database in {None, "", ":memory:"} else {}
    engine = create_engine(
        url,
        connect_args={"check_same_thread": False, "timeout": timeout / 1000},
        **options,
    )

    @event.listens_for(engine, "connect")
    def configure_connection(connection: sqlite3.Connection, _record: object) -> None:
        # Let SQLAlchemy begin transactions so DDL and savepoints roll back together.
        connection.isolation_level = None
        cursor = connection.cursor()
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute(f"PRAGMA busy_timeout={timeout}")
        finally:
            cursor.close()

    @event.listens_for(engine, "begin")
    def begin_transaction(connection: Connection) -> None:
        remaining = connection.get_execution_options().get("sqlite_remaining_seconds")
        bounded_timeout = busy_timeout_ms(remaining) if remaining is not None else timeout
        connection.exec_driver_sql(f"PRAGMA busy_timeout={bounded_timeout}")
        # Writers acquire the SQLite lock before reading guards or idempotency keys.
        statement = (
            "BEGIN IMMEDIATE" if connection.get_execution_options().get("sqlite_write") else "BEGIN"
        )
        connection.exec_driver_sql(statement)

    return engine
