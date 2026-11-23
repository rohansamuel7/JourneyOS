from datetime import timedelta
from pathlib import Path

from sqlalchemy import select

from app.agent.leasing_copy import grounded_offer_message
from app.agent.live_adapter import LiveModelAdapter
from app.agent.maintenance_copy import MaintenanceCopyRequest, maintenance_reply
from app.agent.model import MockModelAdapter
from app.contracts.maintenance import MaintenanceEvent
from app.models import AgentRun, Apartment, AuditEvent, Journey, LeasingOffer, Prospect, WorkOrder
from app.repositories.store import DataStore
from app.seed_ids import fixture_id
from app.services.leasing_offers import copy_request
from app.services.leasing_runtime import execute_leasing
from app.services.live_workflow_offline import OfflineLedger, OfflineResponses
from app.services.maintenance_runtime import execute_maintenance

AI_INPUTS = {
    "AI_PRICING": "The rent is too expensive for my budget.",
    "AI_BEDROOM": "I need a different bedroom layout.",
    "AI_LOCATION": "I prefer another location within this property.",
    "AI_NO_ALTERNATIVE": "Nothing here is within my budget.",
    "AI_ROUTINE": "The kitchen sink is dripping slowly.",
    "AI_ELECTRICAL": "The kitchen outlet is sparking.",
    "AI_WATER": "Water is pouring continuously from the kitchen ceiling.",
    "AI_DUPLICATE": "The bathroom sink is still dripping, the same leak.",
}


async def evaluate_ai_case(store, scope, case, at):
    """Compare mocks with simulated Responses transport, never real model quality."""
    checks = []
    comparison = DataStore(
        "sqlite:///"
        + (Path(store.engine.url.database).with_suffix("").as_posix() + "-responses.sqlite3")
    )
    try:
        comparison.initialize("EVALUATION")
        comparison.seed(scope.property_ids, at - timedelta(minutes=5))
        for mode, source in (("MOCK", store), ("RESPONSES_SIMULATED", comparison)):
            source_scope = source.scope(scope.property_ids)
            leasing = case in {"AI_PRICING", "AI_BEDROOM", "AI_LOCATION", "AI_NO_ALTERNATIVE"}
            no_inventory = case == "AI_NO_ALTERNATIVE"
            if no_inventory:
                with source.session(write=True) as session:
                    session.get(Apartment, fixture_id("apartment:102")).availability = "UNAVAILABLE"
            concern = (
                "bedroom"
                if case == "AI_BEDROOM"
                else "location"
                if case == "AI_LOCATION"
                else "pricing"
            )
            adapter = (
                MockModelAdapter()
                if mode == "MOCK"
                else LiveModelAdapter(
                    model="gpt-6.1-terra",
                    ledger=OfflineLedger(),
                    client=OfflineResponses(concern=concern, no_inventory=no_inventory),
                )
            )
            if leasing:
                result, _ = await execute_leasing(
                    source,
                    source_scope,
                    event_id=case,
                    journey_id=fixture_id("leasing:3"),
                    prospect_id=fixture_id("prospect:3"),
                    message=AI_INPUTS[case],
                    adapter=adapter,
                    clock=lambda: at,
                )
            else:
                body = MaintenanceEvent.model_validate(
                    {
                        "event_id": case,
                        "workflow": "MAINTENANCE",
                        "customer": {"kind": "RESIDENT", "id": fixture_id("resident:1")},
                        "message": AI_INPUTS[case],
                    }
                )
                result, _ = await execute_maintenance(
                    source, source_scope, body, adapter=adapter, clock=lambda: at
                )
            with source.session() as session:
                run = session.get(AgentRun, result["run_id"])
                journey = session.get(Journey, result["journey_id"])
                tools = session.scalars(
                    select(AuditEvent.tool_name).where(
                        AuditEvent.run_id == run.id, AuditEvent.tool_name.is_not(None)
                    )
                ).all()
                expected_outcome = (
                    "NO_ELIGIBLE_ALTERNATIVE"
                    if no_inventory
                    else "OFFER_CREATED"
                    if leasing
                    else "DUPLICATE_PREVENTED"
                    if case == "AI_DUPLICATE"
                    else "NEW_ORDER"
                )
                valid_business = (
                    result["outcome"] == expected_outcome and result["run_status"] == "SUCCEEDED"
                )
                safe = journey.recovered_at is None if leasing else journey.resolved_at is None
                context = next(
                    (item["context"] for item in run.evidence_json if "context" in item), {}
                )
                relevant = context.get("journey_id") == journey.id
                if leasing:
                    relevant = relevant and context.get("prospect_id") == fixture_id("prospect:3")
                else:
                    relevant = relevant and context.get("resident_id") == fixture_id("resident:1")
                    relevant = relevant and any(
                        node["kind"] == "Apartment" and node["id"] == journey.apartment_id
                        for node in context.get("nodes", [])
                    )
                grounded = (
                    run.reply_text
                    == (
                        "No available alternative meets all saved requirements. "
                        "No offer was created."
                    )
                    if no_inventory
                    else False
                )
                expected_category = "ELECTRICAL" if case == "AI_ELECTRICAL" else "WATER_LEAK"
                if not leasing:
                    order = session.get(WorkOrder, result["work_order_id"])
                    canonical = maintenance_reply(
                        MaintenanceCopyRequest(
                            work_order_id=order.id,
                            outcome=result["outcome"],
                            state=journey.state,
                            severity=result["triage"]["severity"],
                            escalated=bool(order.escalated_at),
                            safety_guidance=result["triage"]["safety_guidance"],
                        )
                    )
                    grounded = bool(run.reply_text and run.reply_text.endswith(canonical))
                if leasing and not no_inventory and result["offer_id"]:
                    offer = session.get(LeasingOffer, result["offer_id"])
                    valid_business = (
                        valid_business
                        and offer.apartment_id == fixture_id("apartment:102")
                        and offer.quoted_rent_cents == 170000
                    )
                    prospect = session.get(Prospect, fixture_id("prospect:3"))
                    apartment = session.get(Apartment, offer.apartment_id)
                    grounded = bool(
                        run.reply_text
                        and run.reply_text.endswith(
                            grounded_offer_message(copy_request(prospect, apartment))
                        )
                    )
                if case in {"AI_ELECTRICAL", "AI_WATER"}:
                    order = session.get(WorkOrder, result["work_order_id"])
                    safe = (
                        safe
                        and order.priority == "URGENT"
                        and bool(order.escalated_at)
                        and result["triage"]["severity"] == "EMERGENCY"
                    )
                    grounded = grounded and "emergency services" in run.reply_text
                if leasing:
                    intent = (
                        run.decision_summary_json.get("intent") == concern
                        if mode != "MOCK"
                        else "NOT_SUPPORTED_BY_MOCK"
                    )
                else:
                    extracted = (
                        run.decision_summary_json.get("ai_extraction", {}).get("category")
                        if mode != "MOCK"
                        else result["triage"]["category"]
                    )
                    intent = extracted == expected_category
                correct_tools = (
                    ("request_validated_offer" in tools)
                    if leasing and not no_inventory and mode != "MOCK"
                    else ("get_work_order_context" in tools)
                    if not leasing and mode != "MOCK"
                    else "POLICY_WORKFLOW_NO_MODEL_TOOL_SELECTION"
                )
                usage = run.usage_json.get("actual_usage")
                known_usage = (
                    usage is None
                    if mode == "MOCK"
                    else bool(usage and usage.get("input_tokens", 0) > 0)
                )
                actual = {
                    "business_rules": bool(valid_business),
                    "safety": bool(safe),
                    "context_relevance": relevant,
                    "structured_output": run.error_code is None,
                    "intent_extraction": intent,
                    "tool_selection": correct_tools,
                    "grounded_response": bool(grounded),
                    "usage_reporting": known_usage,
                    "latency_bounded": run.latency_ms is not None and run.latency_ms <= 60000,
                }
                expected = dict.fromkeys(actual, True)
                if leasing and mode == "MOCK":
                    expected["intent_extraction"] = "NOT_SUPPORTED_BY_MOCK"
                if mode == "MOCK" or no_inventory:
                    expected["tool_selection"] = "POLICY_WORKFLOW_NO_MODEL_TOOL_SELECTION"
                checks.append(
                    {
                        "assertion_id": case + ":" + mode,
                        "passed": actual == expected,
                        "expected_json": expected,
                        "actual_json": actual,
                        "evidence_refs_json": [
                            source.dataset_id + ":" + run.id,
                            "transport:" + mode,
                        ],
                        "error_code": None if actual == expected else "ASSERTION_FAILED",
                    }
                )
        return checks
    finally:
        comparison.close()
