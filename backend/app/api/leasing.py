import asyncio
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from app.api.records import DB, Access
from app.context.leasing import retrieve_leasing_context
from app.contracts.context import ApartmentAlternatives, LeasingContext
from app.contracts.leasing import (
    CreateOffer,
    LeasingCommand,
    LeasingEvent,
    LeasingOfferView,
    LeasingResult,
)
from app.contracts.maintenance import MaintenanceEvent, MaintenanceResult
from app.contracts.queries import PageQuery
from app.contracts.records import AgentRunView, Page
from app.models import AgentRun, LeasingOffer
from app.repositories.records import page_records
from app.services.apartment_matching import find_alternatives
from app.services.errors import DomainError
from app.services.leasing_commands import audit_rejected_command, execute_command
from app.services.leasing_offers import leasing_journey, offer_view
from app.services.leasing_runs import saved_event
from app.services.leasing_runtime import execute_leasing
from app.services.maintenance_runtime import execute_maintenance

router = APIRouter(prefix="/api/v1")


@router.get("/agent-runs/{run_id}", response_model=AgentRunView)
def run_evidence(run_id: UUID, session: DB, scope: Access):
    return AgentRunView.model_validate(scope.get(session, AgentRun, str(run_id)))


def result_response(result, status):
    contract = MaintenanceResult if "request_id" in result else LeasingResult
    return JSONResponse(
        status_code=status, content=jsonable_encoder(contract.model_validate(result))
    )


@router.post("/events", response_model=LeasingResult | MaintenanceResult, status_code=201)
def prospect_event(
    body: Annotated[LeasingEvent | MaintenanceEvent, Body(discriminator="workflow")],
    request: Request,
    scope: Access,
):
    if isinstance(body, MaintenanceEvent):
        result, status = asyncio.run(
            execute_maintenance(
                request.app.state.store,
                scope,
                body,
                adapter=request.app.state.model_adapter,
                clock=request.app.state.clock,
            )
        )
        if status == 202:
            result = saved_event(
                request.app.state.store, scope, body.event_id, clock=request.app.state.clock
            )
            status = 202 if result["run_status"] == "RUNNING" else 200
        return result_response(result, status)
    result, status = asyncio.run(
        execute_leasing(
            request.app.state.store,
            scope,
            event_id=body.event_id,
            journey_id=str(body.journey_id),
            prospect_id=str(body.customer.id),
            message=body.message,
            expected_version=body.expected_journey_version,
            adapter=request.app.state.model_adapter,
            clock=request.app.state.clock,
        )
    )
    return result_response(result, status)


@router.get("/events/{event_id}", response_model=LeasingResult | MaintenanceResult)
def event_status(event_id: str, request: Request, scope: Access):
    return saved_event(request.app.state.store, scope, event_id, clock=request.app.state.clock)


@router.get("/journeys/{journey_id}/context", response_model=LeasingContext)
def context(journey_id: UUID, request: Request, session: DB, scope: Access):
    return retrieve_leasing_context(session, scope, str(journey_id), at=request.app.state.clock())


@router.get("/journeys/{journey_id}/alternatives", response_model=ApartmentAlternatives)
def alternatives(journey_id: UUID, session: DB, scope: Access):
    journey = leasing_journey(session, scope, str(journey_id))
    return find_alternatives(session, scope, journey.prospect_id)


@router.get("/journeys/{journey_id}/offers", response_model=Page[LeasingOfferView])
def offers(
    journey_id: UUID,
    query: Annotated[PageQuery, Query()],
    request: Request,
    session: DB,
    scope: Access,
):
    journey = leasing_journey(session, scope, str(journey_id))
    property_id = str(query.property_id) if query.property_id else None
    return page_records(
        session,
        LeasingOffer,
        (LeasingOffer.journey_id == journey.id, *scope.filters(LeasingOffer, property_id)),
        query,
        lambda item: offer_view(item, request.app.state.clock()),
        order_by=[LeasingOffer.created_at.desc(), LeasingOffer.id],
    )


@router.post("/journeys/{journey_id}/offers", response_model=LeasingResult, status_code=201)
def new_offer(journey_id: UUID, body: CreateOffer, request: Request, scope: Access):
    with request.app.state.store.session() as session:
        journey = leasing_journey(session, scope, str(journey_id))
        prospect_id = journey.prospect_id
    result, status = asyncio.run(
        execute_leasing(
            request.app.state.store,
            scope,
            event_id=body.event_id,
            journey_id=str(journey_id),
            prospect_id=prospect_id,
            message=None,
            operation=body.model_dump(mode="json"),
            expected_version=body.expected_journey_version,
            adapter=request.app.state.model_adapter,
            clock=request.app.state.clock,
        )
    )
    return result_response(result, status)


@router.post("/journeys/{journey_id}/commands", response_model=LeasingResult, status_code=201)
def offer_response(journey_id: UUID, body: LeasingCommand, request: Request, scope: Access):
    try:
        result, status = execute_command(
            request.app.state.store, scope, str(journey_id), body, clock=request.app.state.clock
        )
    except DomainError as error:
        if error.status_code not in {403, 404}:
            audit_rejected_command(
                request.app.state.store,
                scope,
                str(journey_id),
                body,
                error.code,
                clock=request.app.state.clock,
            )
        raise
    return result_response(result, status)
