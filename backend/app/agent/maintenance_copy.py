from pydantic import Field

from app.contracts.foundation import StrictContract


class MaintenanceCopyRequest(StrictContract):
    work_order_id: str | None
    outcome: str
    state: str
    severity: str
    escalated: bool
    safety_guidance: str | None


class MaintenanceCopyResponse(StrictContract):
    reply_text: str = Field(min_length=1, max_length=2000)


def maintenance_reply(request: MaintenanceCopyRequest) -> str:
    if request.work_order_id is None:
        reply = "Your report is recorded for manual review. No work order was created yet."
    elif request.outcome == "DUPLICATE_PREVENTED":
        reply = "Your report is linked to the existing work order. No extra work order was created."
    else:
        reply = "Your report and work order are recorded. The issue has not been marked resolved."
    if request.escalated:
        reply += " Internal escalation is recorded."
    if request.safety_guidance:
        # It already says that nobody was contacted.
        return reply + " " + request.safety_guidance
    return (
        reply + " This demo has not contacted emergency services, a vendor, or a human responder."
    )
