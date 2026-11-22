from datetime import datetime

from sqlalchemy import (
    JSON,
    CheckConstraint,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import OwnedRecord, UTCDateTime, choices, owned_constraints, utcnow

LEASING_STATES = ("NEW", "ACTIVE", "AT_RISK", "ALTERNATIVE_OFFERED", "RECOVERED", "LOST")
MAINTENANCE_STATES = (
    "REPORTED",
    "TRIAGED",
    "WORK_ORDER_CREATED",
    "ESCALATED",
    "IN_PROGRESS",
    "RESOLVED",
    "CLOSED",
)
ACTIVE_STATES = LEASING_STATES[:4] + MAINTENANCE_STATES[:5]


class Journey(OwnedRecord):
    __tablename__ = "journeys"
    __table_args__ = owned_constraints(
        UniqueConstraint("id", "prospect_id", "property_id"),
        UniqueConstraint("id", "apartment_id", "property_id"),
        ForeignKeyConstraint(
            ["prospect_id", "property_id"], ["prospects.id", "prospects.property_id"]
        ),
        ForeignKeyConstraint(
            ["resident_id", "apartment_id", "property_id"],
            ["residents.id", "residents.apartment_id", "residents.property_id"],
        ),
        choices("workflow", ("LEASING", "MAINTENANCE")),
        choices("state", LEASING_STATES + MAINTENANCE_STATES),
        CheckConstraint(
            "(workflow='LEASING' AND prospect_id IS NOT NULL "
            "AND resident_id IS NULL AND apartment_id IS NULL) OR "
            "(workflow='MAINTENANCE' AND prospect_id IS NULL AND resident_id IS NOT NULL "
            "AND apartment_id IS NOT NULL AND first_reported_at IS NOT NULL)"
        ),
        CheckConstraint(
            "(workflow='LEASING' AND state IN "
            "('NEW','ACTIVE','AT_RISK','ALTERNATIVE_OFFERED','RECOVERED','LOST')) OR "
            "(workflow='MAINTENANCE' AND state IN "
            "('REPORTED','TRIAGED','WORK_ORDER_CREATED','ESCALATED','IN_PROGRESS','RESOLVED','CLOSED'))"
        ),
        CheckConstraint("state!='RECOVERED' OR recovered_at IS NOT NULL"),
        CheckConstraint("state NOT IN ('RESOLVED','CLOSED') OR resolved_at IS NOT NULL"),
        CheckConstraint("state!='CLOSED' OR closed_at IS NOT NULL"),
        CheckConstraint("resolved_at IS NULL OR resolved_at >= first_reported_at"),
    )
    workflow: Mapped[str] = mapped_column(String(16), index=True)
    prospect_id: Mapped[str | None] = mapped_column(String(36))
    resident_id: Mapped[str | None] = mapped_column(String(36))
    apartment_id: Mapped[str | None] = mapped_column(String(36))
    state: Mapped[str] = mapped_column(String(24), index=True)
    version: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    first_at_risk_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    first_reported_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    recovered_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    closed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    prospect = relationship("Prospect", viewonly=True)
    resident = relationship("Resident", viewonly=True)
    interactions = relationship("Interaction", viewonly=True, order_by="Interaction.received_at")
    offers = relationship("LeasingOffer", viewonly=True)
    work_order = relationship("WorkOrder", viewonly=True, uselist=False)
    audit_events = relationship("AuditEvent", viewonly=True, order_by="AuditEvent.sequence")


class Interaction(OwnedRecord):
    __tablename__ = "interactions"
    __table_args__ = owned_constraints(
        UniqueConstraint("dataset_id", "event_id"),
        ForeignKeyConstraint(
            ["journey_id", "property_id"], ["journeys.id", "journeys.property_id"]
        ),
        ForeignKeyConstraint(
            ["prospect_id", "property_id"], ["prospects.id", "prospects.property_id"]
        ),
        ForeignKeyConstraint(
            ["resident_id", "property_id"], ["residents.id", "residents.property_id"]
        ),
        CheckConstraint(
            "(prospect_id IS NOT NULL AND resident_id IS NULL) OR "
            "(prospect_id IS NULL AND resident_id IS NOT NULL)"
        ),
        choices("processing_status", ("RECEIVED", "PROCESSING", "COMPLETED", "NEEDS_REVIEW")),
    )
    journey_id: Mapped[str | None] = mapped_column(String(36), index=True)
    prospect_id: Mapped[str | None] = mapped_column(String(36))
    resident_id: Mapped[str | None] = mapped_column(String(36))
    event_id: Mapped[str] = mapped_column(String(100))
    payload_hash: Mapped[str] = mapped_column(String(64))
    event_type: Mapped[str] = mapped_column(String(30), default="MESSAGE")
    message: Mapped[str | None] = mapped_column(String(4000))
    received_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    processing_status: Mapped[str] = mapped_column(String(16), default="RECEIVED")
    saved_result_json: Mapped[dict] = mapped_column(JSON, default=dict)
    journey = relationship("Journey", viewonly=True)


class LeasingOffer(OwnedRecord):
    __tablename__ = "leasing_offers"
    __table_args__ = owned_constraints(
        UniqueConstraint("source_interaction_id"),
        ForeignKeyConstraint(
            ["journey_id", "prospect_id", "property_id"],
            ["journeys.id", "journeys.prospect_id", "journeys.property_id"],
        ),
        ForeignKeyConstraint(
            ["apartment_id", "property_id"], ["apartments.id", "apartments.property_id"]
        ),
        ForeignKeyConstraint(
            ["source_interaction_id", "property_id"],
            ["interactions.id", "interactions.property_id"],
        ),
        choices("status", ("OFFERED", "ACCEPTED", "REJECTED", "EXPIRED")),
        CheckConstraint("quoted_rent_cents >= 0 AND expires_at > created_at"),
        CheckConstraint("status!='ACCEPTED' OR accepted_at IS NOT NULL"),
    )
    journey_id: Mapped[str] = mapped_column(String(36))
    prospect_id: Mapped[str] = mapped_column(String(36))
    apartment_id: Mapped[str] = mapped_column(String(36))
    source_interaction_id: Mapped[str] = mapped_column(String(36))
    quoted_rent_cents: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    status: Mapped[str] = mapped_column(String(16), default="OFFERED")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    accepted_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    message: Mapped[str | None] = mapped_column(String(2000))
    matching_rationale_json: Mapped[list | None] = mapped_column(JSON)
    journey = relationship("Journey", viewonly=True)
    apartment = relationship("Apartment", viewonly=True)
