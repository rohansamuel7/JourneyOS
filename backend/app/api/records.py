from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_scope, get_session
from app.contracts.metrics import MetricsResponse
from app.contracts.queries import (
    CustomerQuery,
    JourneyQuery,
    MetricsQuery,
    PageQuery,
    WorkOrderQuery,
)
from app.contracts.records import (
    ApartmentView,
    AuditView,
    CustomerView,
    InteractionView,
    JourneyDetail,
    JourneyView,
    OfferView,
    Page,
    PropertyView,
    TimelineView,
    WorkOrderView,
)
from app.models import (
    Apartment,
    AuditEvent,
    Interaction,
    Journey,
    LeasingOffer,
    Property,
    Prospect,
    Resident,
    WorkOrder,
)
from app.repositories.records import customer_view, page_records
from app.repositories.scope import Scope
from app.services.metrics import calculate_metrics

router = APIRouter(prefix="/api/v1", tags=["records"])
DB = Annotated[Session, Depends(get_session)]
Access = Annotated[Scope, Depends(get_scope)]


def property_filter(query) -> str | None:
    return str(query.property_id) if query.property_id else None


@router.get("/properties", response_model=Page[PropertyView])
def properties(query: Annotated[PageQuery, Query()], session: DB, scope: Access):
    property_id = property_filter(query)
    if property_id:
        scope.require_property(property_id)
    return page_records(
        session,
        Property,
        (
            Property.dataset_id == scope.dataset_id,
            Property.dataset_kind == "DEMO",
            Property.id.in_((property_id,) if property_id else scope.property_ids),
        ),
        query,
        PropertyView,
    )


@router.get("/apartments", response_model=Page[ApartmentView])
def apartments(query: Annotated[PageQuery, Query()], session: DB, scope: Access):
    return page_records(
        session,
        Apartment,
        scope.filters(Apartment, property_filter(query)),
        query,
        ApartmentView,
        order_by=[Apartment.unit_label, Apartment.id],
    )


@router.get("/customers", response_model=Page[CustomerView])
def customers(query: Annotated[CustomerQuery, Query()], session: DB, scope: Access):
    model = Prospect if query.kind == "PROSPECT" else Resident
    return page_records(
        session,
        model,
        scope.filters(model, property_filter(query)),
        query,
        lambda record: customer_view(record, query.kind),
    )


@router.get("/journeys", response_model=Page[JourneyView])
def journeys(query: Annotated[JourneyQuery, Query()], session: DB, scope: Access):
    conditions = list(scope.filters(Journey, property_filter(query)))
    if query.workflow:
        conditions.append(Journey.workflow == query.workflow)
    if query.state:
        conditions.append(Journey.state == query.state)
    return page_records(
        session,
        Journey,
        conditions,
        query,
        JourneyView,
        order_by=[Journey.created_at.desc(), Journey.id],
    )


@router.get("/journeys/{journey_id}", response_model=JourneyDetail)
def journey_detail(journey_id: UUID, session: DB, scope: Access):
    journey = scope.get(session, Journey, str(journey_id))
    kind = "PROSPECT" if journey.prospect_id else "RESIDENT"
    subject = scope.get(
        session,
        Prospect if journey.prospect_id else Resident,
        journey.prospect_id or journey.resident_id,
    )
    offers = session.scalars(
        select(LeasingOffer)
        .where(LeasingOffer.journey_id == journey.id, *scope.filters(LeasingOffer))
        .order_by(LeasingOffer.created_at, LeasingOffer.id)
        .limit(101)
    ).all()
    return JourneyDetail(
        journey=JourneyView.model_validate(journey),
        subject=customer_view(subject, kind),
        offers=[OfferView.model_validate(offer) for offer in offers[:100]],
        offers_truncated=len(offers) > 100,
        work_order=WorkOrderView.model_validate(journey.work_order) if journey.work_order else None,
    )


@router.get("/journeys/{journey_id}/timeline", response_model=TimelineView)
def timeline(journey_id: UUID, query: Annotated[PageQuery, Query()], session: DB, scope: Access):
    journey = scope.get(session, Journey, str(journey_id))
    property_id = property_filter(query)
    if property_id and property_id != journey.property_id:
        scope.require_property(property_id)
    interactions = page_records(
        session,
        Interaction,
        (Interaction.journey_id == journey.id, *scope.filters(Interaction, property_id)),
        query,
        InteractionView,
        order_by=[Interaction.received_at, Interaction.id],
    )
    events = page_records(
        session,
        AuditEvent,
        (AuditEvent.journey_id == journey.id, *scope.filters(AuditEvent, property_id)),
        query,
        AuditView,
        order_by=[AuditEvent.occurred_at, AuditEvent.sequence],
    )
    return TimelineView(interactions=interactions, events=events)


@router.get("/interactions", response_model=Page[InteractionView])
def interactions(query: Annotated[PageQuery, Query()], session: DB, scope: Access):
    return page_records(
        session,
        Interaction,
        scope.filters(Interaction, property_filter(query)),
        query,
        InteractionView,
        order_by=[Interaction.received_at.desc(), Interaction.id],
    )


@router.get("/work-orders", response_model=Page[WorkOrderView])
def work_orders(query: Annotated[WorkOrderQuery, Query()], session: DB, scope: Access):
    conditions = list(scope.filters(WorkOrder, property_filter(query)))
    if query.status:
        conditions.append(WorkOrder.status == query.status)
    if query.priority:
        conditions.append(WorkOrder.priority == query.priority)
    if query.escalated is not None:
        conditions.append(
            WorkOrder.escalated_at.is_not(None)
            if query.escalated
            else WorkOrder.escalated_at.is_(None)
        )
    return page_records(session, WorkOrder, conditions, query, WorkOrderView)


@router.get("/metrics", response_model=MetricsResponse)
def metrics(query: Annotated[MetricsQuery, Query()], request: Request, session: DB, scope: Access):
    return calculate_metrics(
        session,
        scope,
        start=query.start,
        end=query.end,
        now=request.app.state.clock(),
        property_id=property_filter(query),
    )
