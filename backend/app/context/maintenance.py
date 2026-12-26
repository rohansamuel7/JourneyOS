"""Fresh same-unit maintenance context; graph labels never authorize mutations."""

from datetime import UTC, datetime

import networkx as nx
from sqlalchemy import case, func, select

from app.context.graph import build_projection
from app.models import (
    Apartment,
    AuditEvent,
    Interaction,
    Journey,
    MaintenanceRequest,
    Property,
    Resident,
    WorkOrder,
)
from app.services.errors import DomainError


def retrieve_maintenance_context(
    session, scope, resident_id: str, *, journey_id: str | None = None, at: datetime
) -> dict:
    resident = scope.get(session, Resident, resident_id)
    apartment = scope.get(session, Apartment, resident.apartment_id)
    if at.tzinfo is None or at.utcoffset() is None:
        raise DomainError("INVALID_TIMESTAMP", "Context time must include a UTC offset.", 422)
    property_row = session.scalar(
        select(Property).where(
            Property.id == apartment.property_id,
            Property.dataset_id == scope.dataset_id,
            Property.dataset_kind == scope.dataset_kind,
        )
    )
    if property_row is None:
        raise DomainError("RESOURCE_NOT_FOUND", "Maintenance property is unavailable.", 404)
    selected = scope.get(session, Journey, journey_id) if journey_id else None
    if selected and (selected.workflow != "MAINTENANCE" or selected.apartment_id != apartment.id):
        raise DomainError(
            "SUBJECT_MISMATCH", "Journey does not belong to the resident's apartment."
        )
    nodes, edges, relations = {}, [], set()
    omitted = {"nodes": 0, "edges": 0}

    def node(row, kind, label, fields):
        if row.id not in nodes and len(nodes) >= 50:
            omitted["nodes"] += 1
            return
        nodes[row.id] = {
            "id": row.id,
            "kind": kind,
            "label": label,
            "version": getattr(row, "version", None),
            "fields": fields,
        }

    def edge(source, target, kind):
        relation = (source, target, kind)
        if relation in relations:
            return
        if source not in nodes or target not in nodes or len(edges) >= 100:
            omitted["edges"] += 1
            return
        relations.add(relation)
        edges.append({"source": source, "target": target, "kind": kind})

    def resident_node(item):
        node(item, "Resident", item.display_name, {"apartment_id": item.apartment_id})
        edge(item.id, apartment.id, "RESIDES_IN")

    def journey_node(item):
        node(
            item,
            "Journey",
            item.state,
            {
                "workflow": item.workflow,
                "state": item.state,
                "created_at": item.created_at.isoformat(),
            },
        )
        edge(item.id, apartment.id, "CONCERNS_APARTMENT")
        edge(item.id, item.resident_id, "REPORTED_BY")

    def own_first(table):
        # Newer entries of the same apartment must not push out those of the chosen case.
        return [case((table.journey_id == selected.id, 0), else_=1)] if selected else []

    def recent(statement, name, limit=10):
        total = session.scalar(
            select(func.count()).select_from(statement.order_by(None).subquery())
        )
        rows = session.scalars(statement.limit(limit)).all()
        omitted[name] = max(0, total - len(rows))
        return rows

    node(
        apartment,
        "Apartment",
        "Apartment " + apartment.unit_label,
        {"unit_label": apartment.unit_label, "property_id": apartment.property_id},
    )
    resident_node(resident)
    node(property_row, "Property", property_row.name, {"name": property_row.name})
    edge(apartment.id, property_row.id, "BELONGS_TO")
    if selected:
        journey_node(selected)
    unit_journeys = select(Journey.id).where(
        Journey.apartment_id == apartment.id,
        Journey.workflow == "MAINTENANCE",
        *scope.filters(Journey),
    )
    unit_residents = select(Resident.id).where(
        Resident.apartment_id == apartment.id, *scope.filters(Resident)
    )
    journeys = recent(
        select(Journey)
        .where(Journey.id.in_(unit_journeys))
        .order_by(Journey.created_at.desc(), Journey.id),
        "journeys",
    )
    for item in journeys:
        if item.resident_id not in nodes:
            resident_node(scope.get(session, Resident, item.resident_id))
        journey_node(item)
    orders = recent(
        select(WorkOrder)
        .where(WorkOrder.apartment_id == apartment.id, *scope.filters(WorkOrder))
        .order_by(
            case((WorkOrder.status.in_(("OPEN", "IN_PROGRESS")), 0), else_=1),
            WorkOrder.created_at.desc(),
            WorkOrder.id,
        ),
        "work_orders",
    )
    for item in orders:
        node(
            item,
            "WorkOrder",
            item.status,
            {
                "status": item.status,
                "priority": item.priority,
                "category": item.category,
                "location": item.location,
                "journey_id": item.journey_id,
                "escalated_at": item.escalated_at.isoformat() if item.escalated_at else None,
            },
        )
        edge(item.id, apartment.id, "FOR_APARTMENT")
        edge(item.journey_id, item.id, "HAS_WORK_ORDER")
    reports = recent(
        select(MaintenanceRequest)
        .join(Interaction, Interaction.id == MaintenanceRequest.interaction_id)
        .where(
            MaintenanceRequest.apartment_id == apartment.id,
            *scope.filters(MaintenanceRequest),
            *scope.filters(Interaction),
        )
        .order_by(Interaction.received_at.desc(), MaintenanceRequest.id),
        "maintenance_requests",
    )
    for item in reports:
        if item.resident_id not in nodes:
            resident_node(scope.get(session, Resident, item.resident_id))
        node(
            item,
            "MaintenanceRequest",
            item.outcome,
            {
                "category": item.category,
                "location": item.location,
                "urgency": item.urgency,
                "outcome": item.outcome,
                "rule_version": item.rule_version,
                "matched_rule_ids": item.matched_rule_ids,
                "triage": getattr(item, "triage_json", None),
                "work_order_id": item.work_order_id,
            },
        )
        edge(item.resident_id, item.id, "REPORTED_ISSUE")
        edge(item.id, apartment.id, "FOR_APARTMENT")
        if item.work_order_id:
            edge(item.id, item.work_order_id, "HAS_WORK_ORDER")
    interactions = recent(
        select(Interaction)
        .where(Interaction.resident_id.in_(unit_residents), *scope.filters(Interaction))
        .order_by(*own_first(Interaction), Interaction.received_at.desc(), Interaction.id),
        "interactions",
    )
    for item in interactions:
        node(
            item,
            "Interaction",
            item.event_type,
            {
                "event_type": item.event_type,
                "message_excerpt": item.message[:300] if item.message else None,
                "received_at": item.received_at.isoformat(),
            },
        )
        edge(item.resident_id, item.id, "HAS_INTERACTION")
        if item.journey_id:
            edge(item.journey_id, item.id, "HAS_INTERACTION")
    audits = recent(
        select(AuditEvent)
        .where(AuditEvent.journey_id.in_(unit_journeys), *scope.filters(AuditEvent))
        .order_by(
            *own_first(AuditEvent), AuditEvent.occurred_at.desc(), AuditEvent.sequence.desc()
        ),
        "audit_events",
    )
    for item in audits:
        node(
            item,
            "AuditEvent",
            item.kind,
            {
                "kind": item.kind,
                "sequence": item.sequence,
                "from_state": item.from_state,
                "to_state": item.to_state,
                "occurred_at": item.occurred_at.isoformat(),
            },
        )
        edge(item.journey_id, item.id, "HAS_AUDIT_EVENT")
    graph = build_projection(((item["id"], item["kind"]) for item in nodes.values()), relations)
    roots = [resident.id, apartment.id] + ([selected.id] if selected else [])
    neighborhood, included = graph.to_undirected(), set()
    for root in roots:
        included.update(nx.single_source_shortest_path_length(neighborhood, root, cutoff=2))
    discarded_nodes = set(nodes) - included
    discarded_edges = [
        item for item in edges if item["source"] not in included or item["target"] not in included
    ]
    omitted["nodes"] += len(discarded_nodes)
    omitted["edges"] += len(discarded_edges)
    return {
        "resident_id": resident.id,
        "journey_id": selected.id if selected else None,
        "retrieved_at": at.astimezone(UTC).isoformat().replace("+00:00", "Z"),
        "roots": roots,
        "nodes": [item for identifier, item in nodes.items() if identifier in included],
        "edges": [
            item for item in edges if item["source"] in included and item["target"] in included
        ],
        "truncated": any(omitted.values()),
        "omitted_counts": omitted,
    }
