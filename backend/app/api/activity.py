from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import select

from app.api.records import DB, Access
from app.contracts.queries import PageQuery
from app.contracts.records import AgentRunView, AuditView, Page
from app.models import AgentRun, AuditEvent, Interaction, Journey
from app.repositories.records import page_records

router = APIRouter(prefix="/api/v1", tags=["activity"])


class ActivityQuery(PageQuery):
    journey_id: UUID | None = None
    status: Literal["RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "TIMED_OUT"] | None = None


class RunSummary(BaseModel):
    id: str
    journey_id: str
    workflow: str
    status: str
    started_at: datetime
    ended_at: datetime | None
    latency_ms: int | None
    needs_review: bool
    partial_effects: bool
    outcome: str | None
    error_code: str | None
    usage_json: dict


class ToolEvent(AuditView):
    tool_name: str | None
    sanitized_arguments_json: dict
    evidence_refs_json: list


class RunActivity(BaseModel):
    run: AgentRunView
    summary: RunSummary
    events: Page[ToolEvent]


def summary(session, scope, run):
    interaction = scope.get(session, Interaction, run.interaction_id)
    journey = scope.get(session, Journey, interaction.journey_id)
    return RunSummary(
        id=run.id,
        journey_id=journey.id,
        workflow=journey.workflow,
        status=run.status,
        started_at=run.started_at,
        ended_at=run.ended_at,
        latency_ms=run.latency_ms,
        needs_review=run.needs_review,
        partial_effects=run.partial_effects,
        outcome=run.decision_summary_json.get("outcome"),
        error_code=run.error_code,
        usage_json=run.usage_json,
    )


@router.get("/agent-runs", response_model=Page[RunSummary])
def runs(query: Annotated[ActivityQuery, Query()], session: DB, scope: Access):
    conditions = list(
        scope.filters(AgentRun, str(query.property_id) if query.property_id else None)
    )
    if query.status:
        conditions.append(AgentRun.status == query.status)
    if query.journey_id:
        scope.get(session, Journey, str(query.journey_id))
        conditions.append(
            AgentRun.interaction_id.in_(
                select(Interaction.id).where(Interaction.journey_id == str(query.journey_id))
            )
        )
    return page_records(
        session,
        AgentRun,
        conditions,
        query,
        lambda run: summary(session, scope, run),
        order_by=[AgentRun.started_at.desc(), AgentRun.id],
    )


@router.get("/agent-runs/{run_id}/activity", response_model=RunActivity)
def activity(run_id: UUID, query: Annotated[PageQuery, Query()], session: DB, scope: Access):
    run = scope.get(session, AgentRun, str(run_id))
    if query.property_id:
        scope.require_property(str(query.property_id))
        if str(query.property_id) != run.property_id:
            from app.services.errors import DomainError

            raise DomainError("RESOURCE_NOT_FOUND", "Run not found for this property.", 404)
    events = page_records(
        session,
        AuditEvent,
        (AuditEvent.run_id == run.id, *scope.filters(AuditEvent)),
        query,
        ToolEvent,
        order_by=[AuditEvent.occurred_at, AuditEvent.sequence],
    )
    return RunActivity(
        run=AgentRunView.model_validate(run), summary=summary(session, scope, run), events=events
    )
