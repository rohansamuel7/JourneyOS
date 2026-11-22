import pytest
from app.repositories.database import busy_timeout_ms, create_sqlite_engine
from sqlalchemy import Column, ForeignKey, Integer, MetaData, Table, insert, select, text
from sqlalchemy.exc import IntegrityError


@pytest.fixture
def store(tmp_path):
    engine = create_sqlite_engine("sqlite:///" + (tmp_path / "foundation.sqlite3").as_posix())
    metadata = MetaData()
    parent = Table("smoke_parent", metadata, Column("id", Integer, primary_key=True))
    child = Table(
        "smoke_child",
        metadata,
        Column("id", Integer, primary_key=True),
        Column("parent_id", ForeignKey("smoke_parent.id"), nullable=False),
    )
    metadata.create_all(engine)
    yield engine, parent, child
    engine.dispose()


def test_sqlite_commit_and_foreign_keys(store):
    engine, parent, child = store
    with engine.begin() as connection:
        assert connection.scalar(text("PRAGMA foreign_keys")) == 1
        assert connection.scalar(text("PRAGMA busy_timeout")) == 5000
        connection.execute(insert(parent).values(id=1))
        connection.execute(insert(child).values(id=1, parent_id=1))
    with engine.connect() as connection:
        assert connection.execute(select(child.c.parent_id)).scalars().all() == [1]


def test_sqlite_rolls_back_failed_transaction(store):
    engine, parent, _child = store
    with pytest.raises(RuntimeError, match="simulated failure"), engine.begin() as connection:
        connection.execute(insert(parent).values(id=42))
        raise RuntimeError("simulated failure")
    with engine.connect() as connection:
        assert connection.execute(select(parent.c.id)).all() == []


def test_outer_rollback_reverts_committed_savepoint(store):
    engine, parent, _child = store
    with engine.connect() as connection:
        transaction = connection.begin()
        with connection.begin_nested():
            connection.execute(insert(parent).values(id=42))
        assert connection.scalar(select(parent.c.id)) == 42
        transaction.rollback()
    with engine.connect() as connection:
        assert connection.execute(select(parent.c.id)).all() == []


def test_sqlite_rolls_back_transactional_schema_change(store):
    engine, _parent, _child = store
    with pytest.raises(RuntimeError, match="schema change failed"), engine.begin() as connection:
        connection.execute(text("CREATE TABLE rollback_probe (id INTEGER PRIMARY KEY)"))
        raise RuntimeError("schema change failed")
    with engine.connect() as connection:
        table_name = connection.scalar(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name='rollback_probe'")
        )
        assert table_name is None


def test_sqlite_rejects_missing_parent(store):
    engine, _parent, child = store
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(insert(child).values(id=1, parent_id=999))
    with engine.connect() as connection:
        assert connection.execute(select(child)).all() == []


def test_foreign_keys_are_enabled_on_new_connections(store):
    engine, _parent, _child = store
    engine.dispose()
    with engine.connect() as connection:
        assert connection.scalar(text("PRAGMA foreign_keys")) == 1


def test_busy_timeout_respects_remaining_deadline():
    engine = create_sqlite_engine(remaining_seconds=0.125)
    try:
        with engine.connect() as connection:
            assert connection.scalar(text("PRAGMA busy_timeout")) == 125
    finally:
        engine.dispose()
    assert busy_timeout_ms(50) == 5000
    with pytest.raises(TimeoutError):
        busy_timeout_ms(0)


def test_non_sqlite_database_is_rejected():
    with pytest.raises(ValueError, match="Only local SQLite"):
        create_sqlite_engine("postgresql://localhost/demo")
