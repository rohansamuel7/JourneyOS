from pydantic import ValidationError

from app.contracts.foundation import StrictContract
from app.models import Resident
from app.services.cases import persist_maintenance_case
from app.services.errors import DomainError
from app.services.maintenance_records import escalate_order, find_existing_order


class FindOrder(StrictContract):
    resident_id: str


class CreateOrder(StrictContract):
    interaction_id: str


class EscalateOrder(StrictContract):
    work_order_id: str


def dispatch_maintenance_tool(session, scope, interaction, triage, budget, name, arguments, *, at):
    schemas = {
        "find_existing_work_orders": FindOrder,
        "create_work_order": CreateOrder,
        "escalate_work_order": EscalateOrder,
    }
    budget.tool(mutating=name in {"create_work_order", "escalate_work_order"})
    if name not in schemas:
        raise DomainError("TOOL_DENIED", "Tool is not allowed for maintenance.", 403)
    try:
        args = schemas[name].model_validate(arguments)
    except ValidationError:
        raise DomainError(
            "INVALID_TOOL_ARGUMENTS", "Maintenance tool arguments are invalid.", 422
        ) from None
    if name == "find_existing_work_orders":
        if args.resident_id != interaction.resident_id:
            raise DomainError(
                "SUBJECT_MISMATCH", "Tool resident does not match the accepted event."
            )
        resident = scope.get(session, Resident, args.resident_id)
        return find_existing_order(
            session, scope, resident, triage["category"], triage["location"], triage
        )
    if name == "create_work_order":
        if args.interaction_id != interaction.id:
            raise DomainError("SUBJECT_MISMATCH", "Tool input does not match the accepted event.")
        return persist_maintenance_case(
            session,
            scope,
            interaction,
            category=triage["category"],
            location=triage["location"],
            triage=triage,
            at=at,
        )
    if triage["urgency"] != "URGENT":
        raise DomainError("ACTION_DENIED", "Policy escalation requires recorded urgent evidence.")
    return escalate_order(
        session,
        scope,
        args.work_order_id,
        interaction,
        reason=triage["reason"],
        severity=triage["severity"],
        at=at,
    )
