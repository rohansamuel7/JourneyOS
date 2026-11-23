from app.agent.live_tools import LiveTool
from app.models import AgentRun, Interaction, Journey, MaintenanceRequest, WorkOrder
from app.services.journeys import append_audit
from app.services.live_workflow_support import MaintenanceDecision, NoArguments, save_live_trace


async def generate_live_maintenance(
    store, scope, initial, *, adapter, budget, body, context, clock
):
    triage = initial["triage"]
    slim = {
        "resident_id": context["resident_id"],
        "journey_id": initial["journey_id"],
        "policy_classification": {
            key: triage[key] for key in ("category", "severity", "priority", "reason")
        },
        "recorded_outcome": initial["outcome"],
        "work_order_id": initial["work_order_id"],
        "resident_and_unit": [
            {"kind": node["kind"], "label": node["label"]}
            for node in context["nodes"]
            if node["kind"] in {"Resident", "Apartment"}
        ][:2],
        "recent_interactions": [
            {"message_excerpt": (node["fields"].get("message_excerpt") or "")[:150]}
            for node in context["nodes"]
            if node["kind"] == "Interaction"
        ][:2],
        "response_rule": (
            "Write a brief acknowledgement only. Runtime appends authoritative "
            "status and safety guidance. Never assert resolution, dispatch, "
            "scheduling or external contact."
        ),
    }

    def work_context(_args):
        with store.session(remaining_seconds=budget.remaining()) as session:
            request = scope.get(session, MaintenanceRequest, initial["request_id"])
            if not request.work_order_id:
                return {"outcome": request.outcome, "work_order": None, "needs_review": True}
            order = scope.get(session, WorkOrder, request.work_order_id)
            return {
                "id": order.id,
                "status": order.status,
                "priority": order.priority,
                "escalated": order.escalated_at is not None,
                "details": order.details_json or {},
            }

    tools = [
        LiveTool(
            "get_customer_context",
            "Read the accepted resident and apartment context.",
            NoArguments,
            lambda _: slim,
        ),
        LiveTool(
            "get_work_order_context",
            "Read the canonical existing order; never resolve or dispatch.",
            NoArguments,
            work_context,
        ),
        LiveTool(
            "classify_maintenance",
            "Read immutable deterministic safety classification; do not downgrade it.",
            NoArguments,
            lambda _: triage,
        ),
    ]
    with store.session(write=True, remaining_seconds=budget.remaining()) as session:
        run = scope.get(session, AgentRun, initial["run_id"])
        run.evidence_json = [{"context": slim}]
        run.limits_json = budget.snapshot()
        item = scope.get(session, Interaction, initial["interaction_id"])
        append_audit(
            session,
            scope,
            scope.get(session, Journey, item.journey_id),
            item,
            kind="CONTEXT_RETRIEVED",
            at=clock(),
            run_id=run.id,
            result_json={"truncated": context["truncated"], "mode": "LIVE"},
        )
    result = await adapter.execute(
        workflow="MAINTENANCE",
        message=body.message,
        context=slim,
        budget=budget,
        tools=tools,
        result_schema=MaintenanceDecision,
        run_id=initial["run_id"],
    )
    decision = MaintenanceDecision.model_validate(result.payload)
    labels = {
        "WATER_LEAK": "water leak",
        "PLUMBING_OTHER": "plumbing issue",
        "ELECTRICAL": "electrical issue",
        "HVAC": "heating or cooling issue",
        "OTHER": "maintenance issue",
    }
    reply = "Thank you for explaining the " + labels[triage["category"]] + "."
    save_live_trace(store, scope, initial, result.tool_events, clock=clock)
    return {
        "reply": reply + " " + initial["reply"],
        "usage": {"mode": "LIVE", "model": adapter.model, **result.usage},
        "decision": decision.model_dump(mode="json"),
        "evidence": {
            "context": slim,
            "tool_events": result.tool_events,
            "unverified_model_output": decision.model_dump(mode="json"),
            "customer_reply_source": "POLICY_FACTS",
        },
    }
