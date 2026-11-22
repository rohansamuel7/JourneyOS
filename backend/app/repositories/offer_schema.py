from sqlalchemy import inspect


def extend_offer_schema(connection) -> None:
    """Add backward-compatible optional fields without replacing M2 rows or tables."""
    columns = {column["name"] for column in inspect(connection).get_columns("leasing_offers")}
    for name, sql_type in (("message", "VARCHAR(2000)"), ("matching_rationale_json", "JSON")):
        if name not in columns:
            connection.exec_driver_sql(f"ALTER TABLE leasing_offers ADD COLUMN {name} {sql_type}")
