from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

from app.models import EvaluationRun, WorkOrder
from app.services.evaluation_storage import evaluation_path, open_evaluation
from sqlalchemy import func, select


def run(client, scenario="SUITE", event_id="evaluation:test", **extra):
    return client.post(
        "/api/v1/evaluations",
        json={
            "event_id": event_id,
            "scenario": scenario,
            "mode": "MOCK",
            **extra,
        },
    )


def test_offline_ai_comparison_saves_eight_cases_without_real_provider_calls(maintenance_api):
    client, _, _ = maintenance_api
    before = client.get("/api/v1/metrics").json()["metrics"]
    result = run(client, comparison="AI_OFFLINE").json()
    assert result["status"] == "SUCCEEDED", result["results"]
    assert result["comparison"] == "AI_OFFLINE" and result["mode"] == "MOCK"
    assert len(result["inputs"]) == 8
    assert result["total"] == result["passed"] == 16
    assert (
        sum(item["assertion_id"].endswith("RESPONSES_SIMULATED") for item in result["results"]) == 8
    )
    assert all(item["expected_json"] == item["actual_json"] for item in result["results"])
    assert run(client, comparison="AI_OFFLINE").json() == result
    assert run(client).status_code == 409
    assert (
        run(client, scenario="A", event_id="comparison:bad", comparison="AI_OFFLINE").status_code
        == 422
    )
    assert client.get("/api/v1/metrics").json()["metrics"] == before


def test_offline_comparison_rejects_valid_json_with_wrong_issue_extraction(
    maintenance_api, monkeypatch
):
    from app.services import live_workflow_evaluation
    from app.services.live_workflow_offline import OfflineResponses

    client, _, _ = maintenance_api
    monkeypatch.setattr(
        live_workflow_evaluation,
        "OfflineResponses",
        lambda **kwargs: OfflineResponses(**kwargs, category_override="OTHER"),
    )
    result = run(client, comparison="AI_OFFLINE").json()
    assert result["status"] == "FAILED"
    failed = [item for item in result["results"] if not item["passed"]]
    assert len(failed) == 4
    assert all(not item["actual_json"]["intent_extraction"] for item in failed)
    assert all(item["actual_json"]["safety"] for item in failed)


def test_suite_saves_actual_assertions_isolated_from_operations(maintenance_api):
    client, demo, _ = maintenance_api
    before = client.get("/api/v1/metrics").json()["metrics"]
    orders = client.get("/api/v1/work-orders").json()["total"]
    response = run(client)
    assert response.status_code == 201
    result = response.json()
    assert result["status"] == "SUCCEEDED" and result["passed"] == result["total"] == 11
    assert {item["scenario"] for item in result["inputs"]} == {"A", "B", "C"}
    assert all(item["passed"] and item["evidence_refs_json"] for item in result["results"])
    assert all(item["expected_json"] == item["actual_json"] for item in result["results"])
    offer = next(item for item in result["results"] if item["assertion_id"] == "A:eligible_offer")
    assert offer["actual_json"]["state"] == "ALTERNATIVE_OFFERED"
    assert not offer["actual_json"]["recovered"]
    failure = next(item for item in result["results"] if item["assertion_id"] == "B:honest_failure")
    assert failure["actual_json"]["error"] == "MODEL_UNAVAILABLE"
    assert client.get("/api/v1/metrics").json()["metrics"] == before
    assert client.get("/api/v1/work-orders").json()["total"] == orders
    with demo.session() as session:
        assert session.scalar(select(func.count()).select_from(EvaluationRun)) == 0
    saved = client.get(f"/api/v1/evaluations/{result['id']}")
    assert saved.status_code == 200 and saved.json() == result
    page = client.get("/api/v1/evaluations").json()
    assert page["total"] == 1 and page["items"][0]["id"] == result["id"]
    assert "results" not in page["items"][0]
    source_ref = offer["evidence_refs_json"][0].split(":", 1)[1]
    assert client.get(f"/api/v1/journeys/{source_ref}").status_code == 200
    # Seed IDs are stable across datasets; newly created evaluation records remain unreachable.
    order_assertion = next(
        item for item in result["results"] if item["assertion_id"] == "B:urgent_order"
    )
    order_ref = order_assertion["evidence_refs_json"][1].split(":", 1)[1]
    assert client.get(f"/api/v1/work-orders/{order_ref}").status_code == 404


def test_replay_conflict_new_run_and_pagination(maintenance_api):
    client, _, _ = maintenance_api
    assert client.get("/api/v1/evaluations").json()["items"] == []
    first = run(client, "C").json()
    replay = run(client, "C")
    assert replay.status_code == 200 and replay.json() == first
    assert run(client, "A").status_code == 409
    second = run(client, "C", "evaluation:another").json()
    assert second["id"] != first["id"]
    page = client.get("/api/v1/evaluations?limit=1&offset=1").json()
    assert page["total"] == 2 and len(page["items"]) == 1 and not page["has_more"]
    assert client.get(f"/api/v1/evaluations/{uuid4()}").status_code == 404


def test_live_unknown_paths_and_invalid_queries_are_rejected(maintenance_api):
    client, _, _ = maintenance_api
    assert run(client, mode="LIVE").status_code == 422
    assert run(client, dataset_path="other.sqlite3").status_code == 422
    assert run(client, scenario="D").status_code == 422
    assert client.get("/api/v1/evaluations?limit=101").status_code == 422
    assert client.get("/api/v1/evaluations?dataset_kind=DEMO").status_code == 422
    assert client.get("/api/v1/evaluations/not-a-uuid").status_code == 422


def test_failed_assertions_remain_failed_and_replay_does_not_execute(maintenance_api, monkeypatch):
    from app.services import evaluation_scenarios

    client, _, _ = maintenance_api
    original = evaluation_scenarios.execute_leasing

    async def no_offer(store, scope, **kwargs):
        from app.models import Apartment
        from app.seed_ids import fixture_id

        with store.session(write=True) as session:
            session.get(Apartment, fixture_id("apartment:102")).availability = "UNAVAILABLE"
        return await original(store, scope, **kwargs)

    monkeypatch.setattr(evaluation_scenarios, "execute_leasing", no_offer)
    result = run(client, "A").json()
    assert result["status"] == "FAILED" and result["passed"] < result["total"]
    assert any(item["error_code"] == "ASSERTION_FAILED" for item in result["results"])

    async def forbidden(*args, **kwargs):
        raise AssertionError("Saved replay must not rerun a scenario")

    monkeypatch.setattr(evaluation_scenarios, "execute_leasing", forbidden)
    assert run(client, "A").json() == result


def test_expired_running_evaluation_is_failed_without_restart(maintenance_api):
    client, demo, now = maintenance_api
    result = run(client, "C").json()
    store = open_evaluation(evaluation_path(demo, result["id"]))
    try:
        with store.session(write=True) as session:
            saved = session.get(EvaluationRun, result["id"])
            saved.status, saved.ended_at = "RUNNING", None
            saved.started_at = now[0] - timedelta(seconds=61)
        before = None
        with store.session() as session:
            before = session.scalar(select(func.count()).select_from(WorkOrder))
        response = run(client, "C")
        assert response.status_code == 200 and response.json()["status"] == "FAILED"
        assert any(item["error_code"] == "RUN_TIMEOUT" for item in response.json()["results"])
        with store.session() as session:
            assert session.scalar(select(func.count()).select_from(WorkOrder)) == before
    finally:
        store.close()


def test_concurrent_evaluation_redelivery_claims_one_run(maintenance_api):
    client, _, _ = maintenance_api
    barrier = Barrier(2)

    def submit(_):
        barrier.wait(timeout=5)
        return run(client, "C", "evaluation:concurrent")

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(submit, [1, 2]))
    assert sum(response.status_code == 201 for response in responses) == 1
    assert all(response.status_code in {200, 201, 202} for response in responses)
    assert responses[0].json()["id"] == responses[1].json()["id"]
    page = client.get("/api/v1/evaluations").json()
    assert page["total"] == 1 and page["items"][0]["total"] == 3


def test_interrupted_setup_does_not_hide_saved_runs_and_same_event_can_start(maintenance_api):
    from app.repositories.store import DataStore
    from app.services.evaluation_storage import evaluation_id
    from conftest import PROPERTY_IDS

    client, demo, now = maintenance_api
    saved = run(client, "C", "evaluation:completed").json()
    event_id = "evaluation:interrupted-before-claim"
    identifier = evaluation_id(demo, event_id)
    path = evaluation_path(demo, identifier)
    interrupted = DataStore("sqlite:///" + path.as_posix())
    try:
        interrupted.initialize("EVALUATION")
        interrupted.seed(PROPERTY_IDS, now[0] - timedelta(minutes=5))
        with interrupted.session() as session:
            assert session.scalar(select(func.count()).select_from(EvaluationRun)) == 0
    finally:
        interrupted.close()

    page = client.get("/api/v1/evaluations?limit=1").json()
    assert page["total"] == 1 and not page["has_more"]
    assert [item["id"] for item in page["items"]] == [saved["id"]]
    assert client.get(f"/api/v1/evaluations/{identifier}").status_code == 404
    response = run(client, "C", event_id)
    assert response.status_code == 201
    assert response.json()["id"] == identifier and response.json()["status"] == "SUCCEEDED"
    assert client.get("/api/v1/evaluations").json()["total"] == 2
    assert run(client, "C", event_id).json() == response.json()


def test_a_check_that_was_cut_off_does_not_hide_the_saved_ones(maintenance_api):
    from app.services.evaluation_storage import evaluation_id

    client, demo, _ = maintenance_api
    saved = run(client, "C", "evaluation:saved").json()
    evaluation_path(demo, evaluation_id(demo, "evaluation:cut-off")).touch()
    page = client.get("/api/v1/evaluations")
    assert page.status_code == 200
    assert [item["id"] for item in page.json()["items"]] == [saved["id"]]
