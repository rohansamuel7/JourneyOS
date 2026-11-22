"""Request-scoped leasing projection; SQLite records remain the mutation authority."""

from datetime import UTC, datetime

import networkx as nx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.context.graph import build_projection
from app.contracts.context import LeasingContext
from app.contracts.records import ApartmentView
from app.models import Apartment, AuditEvent, Interaction, Journey, LeasingOffer, Property, Prospect
from app.repositories.scope import Scope
from app.services.apartment_matching import find_alternatives
from app.services.errors import DomainError


def retrieve_leasing_context(
    session: Session, scope: Scope, journey_id: str, *, at: datetime
) -> dict:
    journey = scope.get(session, Journey, journey_id)
    if journey.workflow != "LEASING":
        raise DomainError("WORKFLOW_MISMATCH", "Context requires a leasing journey.")
    prospect = scope.get(session, Prospect, journey.prospect_id)
    property_row = session.scalar(
        select(Property).where(
            Property.id == journey.property_id,
            Property.dataset_id == scope.dataset_id,
            Property.dataset_kind == scope.dataset_kind,
        )
    )
    if property_row is None:
        raise DomainError("RESOURCE_NOT_FOUND", "Leasing property is unavailable.", 404)
    if at.tzinfo is None or at.utcoffset() is None:
        raise DomainError("INVALID_TIMESTAMP", "Context time must include a UTC offset.", 422)
    matches = find_alternatives(session, scope, prospect.id)
    nodes, edges = {}, []
    relations = set()
    omitted = {"nodes": 0, "edges": 0}

    def node(identifier, kind, label, fields, version=None):
        if identifier not in nodes and len(nodes) >= 50:
            omitted["nodes"] += 1
            return
        nodes[identifier] = {
            "id": identifier,
            "kind": kind,
            "label": label,
            "version": version,
            "fields": fields,
        }

    def edge(source, target, kind):
        if source not in nodes or target not in nodes:
            return
        relation = (source, target, kind)
        if relation in relations:
            return
        if len(edges) >= 100:
            omitted["edges"] += 1
            return
        relations.add(relation)
        edges.append({"source": source, "target": target, "kind": kind})

    def apartment_node(data):
        node(data["id"], "Apartment", "Apartment " + data["unit_label"], data, data["version"])
        edge(data["id"], property_row.id, "BELONGS_TO")

    node(
        prospect.id,
        "Prospect",
        prospect.display_name,
        {
            "budget_cents": prospect.budget_cents,
            "required_bedrooms": prospect.required_bedrooms,
            "pets_required": prospect.pets_required,
            "property_id": prospect.property_id,
            "interested_apartment_id": prospect.interested_apartment_id,
        },
        prospect.version,
    )
    node(
        journey.id,
        "Journey",
        journey.state,
        {
            "workflow": journey.workflow,
            "state": journey.state,
        },
        journey.version,
    )
    node(property_row.id, "Property", property_row.name, {"name": property_row.name})
    edge(prospect.id, property_row.id, "BELONGS_TO")
    edge(prospect.id, journey.id, "HAS_JOURNEY")
    edge(journey.id, property_row.id, "BELONGS_TO")
    if prospect.interested_apartment_id:
        original = scope.get(session, Apartment, prospect.interested_apartment_id)
        apartment_node(ApartmentView.model_validate(original).model_dump(mode="json"))
        edge(prospect.id, original.id, "INTERESTED_IN")

    # Select inventory examples without duplicating the matching policy. Eligible
    # matches come first so graph truncation cannot hide the selected alternative.
    candidates = {item["apartment"]["id"]: item["apartment"] for item in matches["items"]}
    inventory_query = select(Apartment).where(*scope.filters(Apartment, prospect.property_id))
    inventory_total = session.scalar(select(func.count()).select_from(inventory_query.subquery()))
    examples = session.scalars(
        inventory_query.order_by(Apartment.monthly_rent_cents, Apartment.id).limit(20)
    ).all()
    for apartment in examples:
        if len(candidates) >= 20:
            break
        candidates.setdefault(
            apartment.id, ApartmentView.model_validate(apartment).model_dump(mode="json")
        )
    for data in candidates.values():
        apartment_node(data)
    omitted["inventory"] = max(0, inventory_total - len(candidates))
    omitted["eligible_alternatives"] = max(0, matches["total"] - len(matches["items"]))

    def recent(model, limit, name, ordering):
        conditions = (model.journey_id == journey.id, *scope.filters(model))
        total = session.scalar(select(func.count()).select_from(model).where(*conditions))
        rows = session.scalars(
            select(model).where(*conditions).order_by(*ordering).limit(limit)
        ).all()
        omitted[name] = max(0, total - len(rows))
        return list(reversed(rows))

    for item in recent(
        Interaction, 10, "interactions", [Interaction.received_at.desc(), Interaction.id]
    ):
        node(
            item.id,
            "Interaction",
            item.event_type,
            {
                "event_type": item.event_type,
                "message_excerpt": item.message[:300] if item.message else None,
                "received_at": item.received_at.isoformat(),
            },
        )
        edge(journey.id, item.id, "HAS_INTERACTION")
    for item in recent(
        LeasingOffer, 10, "offers", [LeasingOffer.created_at.desc(), LeasingOffer.id]
    ):
        node(
            item.id,
            "LeasingOffer",
            item.status,
            {
                "status": item.status,
                "apartment_id": item.apartment_id,
                "quoted_rent_cents": item.quoted_rent_cents,
                "expires_at": item.expires_at.isoformat(),
            },
        )
        edge(journey.id, item.id, "OFFERED_ALTERNATIVE")
        apartment = scope.get(session, Apartment, item.apartment_id)
        apartment_node(ApartmentView.model_validate(apartment).model_dump(mode="json"))
        edge(item.id, apartment.id, "FOR_APARTMENT")
    for item in recent(AuditEvent, 10, "audit_events", [AuditEvent.sequence.desc()]):
        node(
            item.id,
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
        edge(journey.id, item.id, "HAS_AUDIT_EVENT")

    graph = build_projection(
        ((item["id"], item["kind"]) for item in nodes.values()),
        ((item["source"], item["target"], item["kind"]) for item in edges),
    )
    # Relationship direction carries meaning; neighborhood distance uses either
    # direction so a stored Apartment -> Property FK remains reachable.
    roots = [prospect.id, journey.id]
    included = set()
    neighborhood = graph.to_undirected()
    for root in roots:
        included.update(nx.single_source_shortest_path_length(neighborhood, root, cutoff=2))
    return LeasingContext(
        journey_id=journey.id,
        prospect_id=prospect.id,
        retrieved_at=at.astimezone(UTC).isoformat().replace("+00:00", "Z"),
        roots=roots,
        nodes=[value for key, value in nodes.items() if key in included],
        edges=[
            value for value in edges if value["source"] in included and value["target"] in included
        ],
        truncated=any(omitted.values()),
        omitted_counts=omitted,
        alternatives=matches,
    ).model_dump(mode="json")
