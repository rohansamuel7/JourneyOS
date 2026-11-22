from app.models import AuditEvent, Interaction
from app.seed_ids import fixture_id
from sqlalchemy import func, select
from test_maintenance_workflow import report


def test_activity_reads_saved_run_and_tool_events_without_side_effects(maintenance_api):
    client, store, _ = maintenance_api
    result = report(client).json()
    with store.session() as session:
        before = (
            session.scalar(select(func.count()).select_from(Interaction)),
            session.scalar(select(func.count()).select_from(AuditEvent)),
        )
    runs = client.get("/api/v1/agent-runs").json()
    assert runs["total"] == 1
    summary = runs["items"][0]
    assert summary["id"] == result["run_id"]
    assert summary["journey_id"] == result["journey_id"]
    assert summary["workflow"] == "MAINTENANCE"
    assert summary["outcome"] == "NEW_ORDER" and summary["status"] == "SUCCEEDED"
    detail = client.get(f"/api/v1/agent-runs/{result['run_id']}/activity").json()
    tools = [item["tool_name"] for item in detail["events"]["items"] if item["tool_name"]]
    assert tools == ["find_existing_work_orders", "create_work_order"]
    assert detail["run"]["usage_json"]["actual_usage"] is None
    assert detail["run"]["evidence_json"]
    assert detail["summary"] == summary
    assert client.get("/api/v1/agent-runs?status=FAILED").json()["total"] == 0
    assert client.get(f"/api/v1/agent-runs?journey_id={result['journey_id']}").json()["total"] == 1
    assert client.get("/api/v1/agent-runs?limit=1&offset=1").json()["items"] == []
    with store.session() as session:
        assert before == (
            session.scalar(select(func.count()).select_from(Interaction)),
            session.scalar(select(func.count()).select_from(AuditEvent)),
        )


def test_activity_validation_and_property_scope(maintenance_api):
    client, _, _ = maintenance_api
    for query in ("limit=101", "status=UNKNOWN", "dataset_kind=EVALUATION", "journey_id=invalid"):
        assert client.get("/api/v1/agent-runs?" + query).status_code == 422
    assert client.get("/api/v1/agent-runs/invalid/activity").status_code == 422
    foreign = fixture_id("property:foreign")
    assert client.get(f"/api/v1/agent-runs?property_id={foreign}").status_code == 403
    assert client.get(f"/api/v1/agent-runs/{foreign}/activity").status_code == 404
