from sqlalchemy import inspect


def extend_maintenance_schema(connection):
    for table, column in (("maintenance_requests", "triage_json"), ("work_orders", "details_json")):
        columns = {item["name"] for item in inspect(connection).get_columns(table)}
        if column not in columns:
            connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} JSON")
