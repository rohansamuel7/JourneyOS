import pytest
from app.context.graph import build_projection
from app.repositories.database import create_sqlite_engine
from sqlalchemy import text


def test_small_projection_from_persisted_rows():
    engine = create_sqlite_engine()
    try:
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE smoke_nodes (id TEXT PRIMARY KEY, kind TEXT)"))
            connection.execute(
                text("INSERT INTO smoke_nodes VALUES (:id, :kind)"),
                [
                    {"id": "property:fixture", "kind": "Property"},
                    {"id": "apartment:fixture", "kind": "Apartment"},
                ],
            )
        with engine.connect() as connection:
            nodes = [
                tuple(row) for row in connection.execute(text("SELECT id,kind FROM smoke_nodes"))
            ]
        graph = build_projection(nodes, [("apartment:fixture", "property:fixture", "BELONGS_TO")])
        assert graph.number_of_nodes() == 2
        assert graph.number_of_edges() == 1
        assert graph.nodes["apartment:fixture"]["kind"] == "Apartment"
        assert graph["apartment:fixture"]["property:fixture"][0]["kind"] == "BELONGS_TO"
        assert graph.is_directed() and graph.is_multigraph()
    finally:
        engine.dispose()


def test_projection_rejects_missing_node():
    with pytest.raises(ValueError, match="absent"):
        build_projection([("a", "Apartment")], [("a", "missing", "BELONGS_TO")])


def test_projection_enforces_node_limit():
    with pytest.raises(ValueError, match="50-node"):
        build_projection(((str(index), "Fixture") for index in range(51)), [])
