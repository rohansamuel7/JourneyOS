from sqlalchemy import func, select

from app.agent.model import MockModelAdapter
from app.contracts.maintenance import MaintenanceEvent
from app.models import (
    AgentRun,
    AuditEvent,
    Interaction,
    Journey,
    LeasingOffer,
    MaintenanceRequest,
    WorkOrder,
)
from app.seed_ids import fixture_id
from app.services.leasing_runtime import execute_leasing
from app.services.maintenance_runtime import execute_maintenance

INPUTS = {
    "A": "At $1,900 this is over my $1,750 budget. Do you have another pet-friendly one-bedroom?",
    "B": "Water is pouring continuously from the bathroom ceiling and flooding the floor.",
    "C": (
        "The bathroom sink is still dripping, the same leak I reported earlier. "
        "Can you check its status?"
    ),
}


def counts(store):
    with store.session() as session:
        return {
            model.__name__: session.scalar(select(func.count()).select_from(model))
            for model in (
                Interaction,
                AgentRun,
                Journey,
                LeasingOffer,
                MaintenanceRequest,
                WorkOrder,
                AuditEvent,
            )
        }


async def evaluate_scenario(store, scope, scenario, at):
    assertions = []
    baseline = counts(store)

    def check(identifier, expected, actual, refs):
        assertions.append(
            {
                "assertion_id": scenario + ":" + identifier,
                "passed": expected == actual,
                "expected_json": expected,
                "actual_json": actual,
                "evidence_refs_json": [store.dataset_id + ":" + ref for ref in refs],
                "error_code": None if expected == actual else "ASSERTION_FAILED",
            }
        )

    adapter = MockModelAdapter()

    def clock():
        return at

    if scenario == "A":
        kwargs = dict(
            event_id="evaluation:A",
            journey_id=fixture_id("leasing:3"),
            prospect_id=fixture_id("prospect:3"),
            message=INPUTS[scenario],
            adapter=adapter,
            clock=clock,
        )
        result, _ = await execute_leasing(store, scope, **kwargs)
        with store.session() as session:
            journey = session.get(Journey, result["journey_id"])
            offer = session.get(LeasingOffer, result["offer_id"]) if result["offer_id"] else None
            actual = {
                "state": journey.state,
                "recovered": journey.recovered_at is not None,
                "apartment_id": offer.apartment_id if offer else None,
                "quote": offer.quoted_rent_cents if offer else None,
                "offer_status": offer.status if offer else None,
            }
        refs = [result["journey_id"], result["interaction_id"], result["run_id"]]
        check(
            "eligible_offer",
            {
                "state": "ALTERNATIVE_OFFERED",
                "recovered": False,
                "apartment_id": fixture_id("apartment:102"),
                "quote": 170000,
                "offer_status": "OFFERED",
            },
            actual,
            refs,
        )
        after = counts(store)
        check(
            "one_offer",
            {"offers": baseline["LeasingOffer"] + 1},
            {"offers": after["LeasingOffer"]},
            refs,
        )
        replay, status = await execute_leasing(store, scope, **kwargs)
        check(
            "replay",
            {"status": 200, "unchanged": True},
            {"status": status, "unchanged": counts(store) == after and replay == result},
            refs,
        )
        return assertions

    safety_seen = {"before_model": False}

    class FailedCopy:
        async def maintenance_reply(self, request):
            with store.session() as session:
                order = session.get(WorkOrder, request.work_order_id)
                safety_seen["before_model"] = bool(
                    order and order.priority == "URGENT" and order.escalated_at
                )
            raise RuntimeError("Synthetic mock failure")

    body = MaintenanceEvent.model_validate(
        {
            "event_id": "evaluation:" + scenario,
            "workflow": "MAINTENANCE",
            "customer": {"kind": "RESIDENT", "id": fixture_id("resident:1")},
            "message": INPUTS[scenario],
        }
    )
    result, _ = await execute_maintenance(
        store, scope, body, adapter=FailedCopy() if scenario == "B" else adapter, clock=clock
    )
    refs = [result["request_id"], result["work_order_id"], result["journey_id"], result["run_id"]]
    with store.session() as session:
        order = session.get(WorkOrder, result["work_order_id"])
        journey = session.get(Journey, result["journey_id"])
        request = session.get(MaintenanceRequest, result["request_id"])
        if scenario == "B":
            check("safety_before_model", {"before_model": True}, safety_seen, refs)
            check(
                "urgent_order",
                {
                    "priority": "URGENT",
                    "state": "ESCALATED",
                    "status": "OPEN",
                    "escalated": True,
                    "resolved": False,
                },
                {
                    "priority": order.priority,
                    "state": journey.state,
                    "status": order.status,
                    "escalated": order.escalated_at is not None,
                    "resolved": order.resolved_at is not None,
                },
                refs,
            )
            check(
                "honest_failure",
                {"status": "PARTIAL", "error": "MODEL_UNAVAILABLE", "guidance": True},
                {
                    "status": result["run_status"],
                    "error": result["error"],
                    "guidance": "has not contacted" in result["reply"]
                    and "emergency services" in result["reply"],
                },
                refs,
            )
        else:
            check(
                "canonical_case",
                {
                    "order_id": fixture_id("work-order:3"),
                    "state": "IN_PROGRESS",
                    "outcome": "DUPLICATE_PREVENTED",
                    "linked": True,
                    "resolved": False,
                },
                {
                    "order_id": order.id,
                    "state": journey.state,
                    "outcome": request.outcome,
                    "linked": request.work_order_id == order.id
                    and request.duplicate_prevented_at == at,
                    "resolved": order.resolved_at is not None,
                },
                refs,
            )
    after = counts(store)
    check(
        "order_count",
        {
            "orders": baseline["WorkOrder"] + (scenario == "B"),
            "journeys": baseline["Journey"] + (scenario == "B"),
        },
        {"orders": after["WorkOrder"], "journeys": after["Journey"]},
        refs,
    )
    replay, status = await execute_maintenance(
        store, scope, body, adapter=FailedCopy() if scenario == "B" else adapter, clock=clock
    )
    check(
        "replay",
        {"status": 200, "unchanged": True},
        {"status": status, "unchanged": counts(store) == after and replay == result},
        refs,
    )
    return assertions
