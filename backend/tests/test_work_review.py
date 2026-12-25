from app.models import AuditEvent
from sqlalchemy import select
from test_maintenance_workflow import order_action, report

HEATING = "The living room heating is not working."


def listed(client, order_id):
    rows = client.get("/api/v1/work-orders?limit=100").json()["items"]
    return next(row for row in rows if row["id"] == order_id)


def step_from(client, seen, event_id, **command):
    """A step from someone who still has the case on screen as it was when they opened it."""
    return client.post(
        f"/api/v1/work-orders/{seen['work_order']['id']}/commands",
        json={
            "event_id": event_id,
            "expected_journey_version": seen["journey"]["version"],
            "expected_work_order_version": seen["work_order"]["version"],
            "command": command,
        },
    )


def test_a_review_is_kept_and_undone_without_changing_the_repair(maintenance_api):
    client, store, _ = maintenance_api
    order_id = report(client, HEATING).json()["work_order_id"]
    before = client.get(f"/api/v1/work-orders/{order_id}").json()
    assert listed(client, order_id)["reviewed_at"] is None

    saved = order_action(client, order_id, "REVIEW_WORK")
    assert saved.status_code == 201 and saved.json()["outcome"] == "REVIEWED"
    assert listed(client, order_id)["reviewed_at"]

    undone = order_action(client, order_id, "UNREVIEW_WORK")
    assert undone.status_code == 201 and undone.json()["outcome"] == "REVIEW_UNDONE"
    assert listed(client, order_id)["reviewed_at"] is None

    after = client.get(f"/api/v1/work-orders/{order_id}").json()
    assert after["work_order"]["status"] == before["work_order"]["status"]
    assert after["work_order"]["priority"] == before["work_order"]["priority"]
    assert after["journey"]["state"] == before["journey"]["state"]
    assert after["escalation_reason"] == before["escalation_reason"]
    with store.session() as session:
        kinds = session.scalars(
            select(AuditEvent.kind).where(AuditEvent.journey_id == after["journey"]["id"])
        ).all()
    assert {"REVIEW_WORK", "UNREVIEW_WORK"} <= set(kinds)


def test_news_about_a_reviewed_repair_asks_for_someone_again(maintenance_api):
    client, _, _ = maintenance_api
    order_id = report(client, HEATING, "review:first").json()["work_order_id"]
    order_action(client, order_id, "REVIEW_WORK")
    assert listed(client, order_id)["reviewed_at"]
    again = report(client, HEATING, "review:second").json()
    assert again["work_order_id"] == order_id and again["outcome"] == "DUPLICATE_PREVENTED"
    assert listed(client, order_id)["reviewed_at"] is None


def test_a_repeated_report_refuses_steps_from_someone_who_has_not_seen_it(maintenance_api):
    client, _, _ = maintenance_api
    order_id = report(client, HEATING, "unseen:first").json()["work_order_id"]
    order_action(client, order_id, "START_WORK")
    seen = client.get(f"/api/v1/work-orders/{order_id}").json()
    again = report(client, HEATING, "unseen:second").json()
    assert again["work_order_id"] == order_id and again["outcome"] == "DUPLICATE_PREVENTED"

    details = "Bled the radiator."
    for refused in (
        step_from(client, seen, "unseen:review", type="REVIEW_WORK"),
        step_from(client, seen, "unseen:resolve", type="RESOLVE_WORK", details=details),
    ):
        assert refused.status_code == 409 and refused.json()["code"] == "STALE_VERSION"
    current = client.get(f"/api/v1/work-orders/{order_id}").json()
    assert current["work_order"]["status"] == "IN_PROGRESS"
    assert listed(client, order_id)["reviewed_at"] is None

    # The same event delivered twice is not another report, so the case has not changed again.
    report(client, HEATING, "unseen:second")
    saved = step_from(client, current, "seen:resolve", type="RESOLVE_WORK", details=details)
    assert saved.status_code == 201 and saved.json()["outcome"] == "RESOLVED"


def test_an_urgent_repeated_report_still_escalates_work_that_has_not_started(maintenance_api):
    client, _, _ = maintenance_api
    order_id = report(client, event_id="urgent:first").json()["work_order_id"]
    assert client.get(f"/api/v1/work-orders/{order_id}").json()["journey"]["state"] == (
        "WORK_ORDER_CREATED"
    )
    urgent = report(
        client, "The kitchen sink is still leaking and flooding the floor.", "urgent:second"
    ).json()
    assert urgent["work_order_id"] == order_id and urgent["outcome"] == "DUPLICATE_PREVENTED"
    escalated = client.get(f"/api/v1/work-orders/{order_id}").json()
    assert escalated["journey"]["state"] == "ESCALATED"
    assert escalated["work_order"]["priority"] == "URGENT"


def test_a_case_that_changed_or_ended_cannot_be_reviewed(maintenance_api):
    client, _, _ = maintenance_api
    order_id = report(client, HEATING).json()["work_order_id"]
    old = client.get(f"/api/v1/work-orders/{order_id}").json()
    order_action(client, order_id, "START_WORK")
    late = step_from(client, old, "review:late", type="REVIEW_WORK")
    assert late.status_code == 409 and late.json()["code"] == "STALE_VERSION"
    order_action(client, order_id, "RESOLVE_WORK", details="Bled the radiator.")
    ended = order_action(client, order_id, "REVIEW_WORK")
    assert ended.status_code == 409 and ended.json()["code"] == "INVALID_TRANSITION"
