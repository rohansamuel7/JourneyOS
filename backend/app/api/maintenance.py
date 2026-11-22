from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from app.api.records import DB, Access
from app.context.maintenance import retrieve_maintenance_context
from app.contracts.maintenance import (
    CreateWorkBody,
    FeedbackBody,
    MaintenanceContext,
    MaintenanceOrderDetail,
    MaintenanceOrderView,
    MaintenanceRequestView,
    MaintenanceResult,
    WorkCommandBody,
)
from app.contracts.queries import PageQuery
from app.contracts.records import JourneyView, Page
from app.models import AuditEvent, MaintenanceRequest, Resident
from app.repositories.records import customer_view, page_records
from app.services.errors import DomainError
from app.services.maintenance_commands import (
    ensure_work_order,
    execute_work_command,
    record_feedback,
    record_work_denial,
)
from app.services.work_order_actions import work_case

router = APIRouter(prefix="/api/v1")


class MaintenanceQuery(PageQuery):
    resident_id: UUID | None = None


class ContextQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    journey_id: UUID | None = None


def request_view(record):
    return MaintenanceRequestView(
        id=record.id,
        property_id=record.property_id,
        resident_id=record.resident_id,
        apartment_id=record.apartment_id,
        journey_id=record.journey_id,
        work_order_id=record.work_order_id,
        category=record.category,
        location=record.location,
        urgency=record.urgency,
        outcome=record.outcome,
        triage=record.triage_json,
        message=record.interaction.message,
        received_at=record.interaction.received_at,
    )


@router.get("/maintenance-requests", response_model=Page[MaintenanceRequestView])
def requests(query: Annotated[MaintenanceQuery, Query()], session: DB, scope: Access):
    conditions = list(
        scope.filters(MaintenanceRequest, str(query.property_id) if query.property_id else None)
    )
    if query.resident_id:
        scope.get(session, Resident, str(query.resident_id))
        conditions.append(MaintenanceRequest.resident_id == str(query.resident_id))
    return page_records(
        session,
        MaintenanceRequest,
        conditions,
        query,
        request_view,
        order_by=[MaintenanceRequest.id],
    )


@router.get("/residents/{resident_id}/context", response_model=MaintenanceContext)
def context(
    resident_id: UUID,
    query: Annotated[ContextQuery, Query()],
    request: Request,
    session: DB,
    scope: Access,
):
    return retrieve_maintenance_context(
        session,
        scope,
        str(resident_id),
        journey_id=str(query.journey_id) if query.journey_id else None,
        at=request.app.state.clock(),
    )


@router.get("/work-orders/{order_id}", response_model=MaintenanceOrderDetail)
def detail(order_id: UUID, session: DB, scope: Access):
    order, journey = work_case(session, scope, str(order_id))
    reports = page_records(
        session,
        MaintenanceRequest,
        (MaintenanceRequest.work_order_id == order.id, *scope.filters(MaintenanceRequest)),
        PageQuery(limit=100),
        request_view,
    )
    feedback = session.scalars(
        select(AuditEvent)
        .where(
            AuditEvent.journey_id == journey.id,
            AuditEvent.kind == "RESIDENT_FEEDBACK",
            *scope.filters(AuditEvent),
        )
        .order_by(AuditEvent.sequence.desc())
        .limit(10)
    ).all()
    details = order.details_json or {}
    return MaintenanceOrderDetail(
        work_order=MaintenanceOrderView.model_validate(order),
        journey=JourneyView.model_validate(journey),
        resident=customer_view(scope.get(session, Resident, journey.resident_id), "RESIDENT"),
        requests=reports,
        escalation_reason=details.get("escalation_reason"),
        resolution_details=details.get("resolution_details"),
        feedback=[item.result_json for item in reversed(feedback)],
    )


@router.post("/work-orders/{order_id}/commands", response_model=MaintenanceResult, status_code=201)
def command(order_id: UUID, body: WorkCommandBody, request: Request, scope: Access):
    from app.api.leasing import result_response

    try:
        result, status = execute_work_command(
            request.app.state.store, scope, str(order_id), body, clock=request.app.state.clock
        )
    except DomainError as error:
        if error.status_code not in {403, 404}:
            record_work_denial(
                request.app.state.store,
                scope,
                str(order_id),
                body,
                error.code,
                clock=request.app.state.clock,
            )
        raise
    return result_response(result, status)


@router.post("/work-orders/{order_id}/feedback", response_model=MaintenanceResult, status_code=201)
def feedback(order_id: UUID, body: FeedbackBody, request: Request, scope: Access):
    from app.api.leasing import result_response

    result, status = record_feedback(
        request.app.state.store, scope, str(order_id), body, clock=request.app.state.clock
    )
    return result_response(result, status)


@router.post(
    "/maintenance-requests/{request_id}/work-order",
    response_model=MaintenanceResult,
    status_code=201,
)
def create_or_associate(request_id: UUID, body: CreateWorkBody, request: Request, scope: Access):
    from app.api.leasing import result_response

    result, status = ensure_work_order(
        request.app.state.store, scope, str(request_id), body, clock=request.app.state.clock
    )
    return result_response(result, status)
