from typing import Any, Literal

from app.contracts.foundation import StrictContract
from app.contracts.records import ApartmentView


class ApartmentMatch(StrictContract):
    apartment: ApartmentView
    score: int
    rationale: list[str]


class ApartmentAlternatives(StrictContract):
    items: list[ApartmentMatch]
    total: int
    has_more: bool
    exclusions: dict[str, int]
    policy_version: Literal["leasing-v1"] = "leasing-v1"


class ContextNode(StrictContract):
    id: str
    kind: str
    label: str
    version: int | None
    fields: dict[str, Any]


class ContextEdge(StrictContract):
    source: str
    target: str
    kind: str


class LeasingContext(StrictContract):
    journey_id: str
    prospect_id: str
    retrieved_at: str
    roots: list[str]
    nodes: list[ContextNode]
    edges: list[ContextEdge]
    truncated: bool
    omitted_counts: dict[str, int]
    alternatives: ApartmentAlternatives
