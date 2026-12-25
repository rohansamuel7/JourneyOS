from datetime import datetime

from sqlalchemy import (
    JSON,
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import OwnedRecord, UTCDateTime, choices, owned_constraints, utcnow

CATEGORIES = ("WATER_LEAK", "PLUMBING_OTHER", "ELECTRICAL", "HVAC", "OTHER")
LOCATIONS = ("KITCHEN", "BATHROOM", "BEDROOM", "LIVING_AREA", "OTHER", "UNKNOWN")


class MaintenanceRequest(OwnedRecord):
    __tablename__ = "maintenance_requests"
    __table_args__ = owned_constraints(
        UniqueConstraint("interaction_id"),
        UniqueConstraint("id", "journey_id", "property_id"),
        ForeignKeyConstraint(
            ["interaction_id", "property_id"], ["interactions.id", "interactions.property_id"]
        ),
        ForeignKeyConstraint(
            ["resident_id", "apartment_id", "property_id"],
            ["residents.id", "residents.apartment_id", "residents.property_id"],
        ),
        ForeignKeyConstraint(
            ["journey_id", "apartment_id", "property_id"],
            ["journeys.id", "journeys.apartment_id", "journeys.property_id"],
        ),
        ForeignKeyConstraint(
            ["work_order_id", "journey_id", "property_id"],
            ["work_orders.id", "work_orders.journey_id", "work_orders.property_id"],
        ),
        choices("category", CATEGORIES),
        choices("location", LOCATIONS),
        choices("urgency", ("NORMAL", "URGENT", "REVIEW")),
        choices("outcome", ("NEW_ORDER", "DUPLICATE_PREVENTED", "NEEDS_REVIEW")),
        CheckConstraint(
            "outcome!='DUPLICATE_PREVENTED' OR "
            "(work_order_id IS NOT NULL AND duplicate_prevented_at IS NOT NULL)"
        ),
    )
    interaction_id: Mapped[str] = mapped_column(String(36))
    resident_id: Mapped[str] = mapped_column(String(36))
    apartment_id: Mapped[str] = mapped_column(String(36))
    journey_id: Mapped[str] = mapped_column(String(36))
    category: Mapped[str] = mapped_column(String(24))
    location: Mapped[str] = mapped_column(String(24))
    urgency: Mapped[str] = mapped_column(String(12), default="NORMAL")
    rule_version: Mapped[str] = mapped_column(String(30), default="demo-v1")
    matched_rule_ids: Mapped[list] = mapped_column(JSON, default=list)
    work_order_id: Mapped[str | None] = mapped_column(String(36))
    outcome: Mapped[str] = mapped_column(String(24), default="NEEDS_REVIEW")
    duplicate_prevented_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    triage_json: Mapped[dict | None] = mapped_column(JSON)
    interaction = relationship("Interaction", viewonly=True)
    work_order = relationship(
        "WorkOrder",
        foreign_keys=(
            "[MaintenanceRequest.work_order_id, "
            "MaintenanceRequest.journey_id, MaintenanceRequest.property_id]"
        ),
        viewonly=True,
    )


class WorkOrder(OwnedRecord):
    __tablename__ = "work_orders"
    __table_args__ = owned_constraints(
        UniqueConstraint("journey_id"),
        UniqueConstraint("id", "journey_id", "property_id"),
        ForeignKeyConstraint(
            ["journey_id", "apartment_id", "property_id"],
            ["journeys.id", "journeys.apartment_id", "journeys.property_id"],
        ),
        ForeignKeyConstraint(
            ["original_request_id", "journey_id", "property_id"],
            [
                "maintenance_requests.id",
                "maintenance_requests.journey_id",
                "maintenance_requests.property_id",
            ],
        ),
        choices("status", ("OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED")),
        choices("priority", ("NORMAL", "URGENT")),
        choices("category", CATEGORIES),
        choices("location", LOCATIONS),
        CheckConstraint("status NOT IN ('RESOLVED','CLOSED') OR resolved_at IS NOT NULL"),
        CheckConstraint("status!='CLOSED' OR closed_at IS NOT NULL"),
        Index(
            "uq_active_incident",
            "property_id",
            "apartment_id",
            "incident_key",
            unique=True,
            sqlite_where=text("status IN ('OPEN','IN_PROGRESS')"),
        ),
    )
    journey_id: Mapped[str] = mapped_column(String(36))
    original_request_id: Mapped[str] = mapped_column(String(36))
    apartment_id: Mapped[str] = mapped_column(String(36))
    incident_key: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(24))
    location: Mapped[str] = mapped_column(String(24))
    status: Mapped[str] = mapped_column(String(16), default="OPEN")
    priority: Mapped[str] = mapped_column(String(12), default="NORMAL")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    escalated_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    closed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    version: Mapped[int] = mapped_column(Integer, default=0)
    details_json: Mapped[dict | None] = mapped_column(JSON)
    journey = relationship("Journey", viewonly=True)

    @property
    def reviewed_at(self) -> datetime | None:
        saved = (self.details_json or {}).get("reviewed_at")
        return datetime.fromisoformat(saved) if saved else None

    requests = relationship(
        "MaintenanceRequest",
        foreign_keys=(
            "[MaintenanceRequest.work_order_id, "
            "MaintenanceRequest.journey_id, MaintenanceRequest.property_id]"
        ),
        viewonly=True,
    )
