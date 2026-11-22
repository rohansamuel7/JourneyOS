from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import OwnedRecord, Record, choices, owned_constraints


class Property(Record):
    __tablename__ = "properties"
    __table_args__ = (
        UniqueConstraint("id", "dataset_id", "dataset_kind"),
        choices("dataset_kind", ("DEMO", "EVALUATION")),
    )
    name: Mapped[str] = mapped_column(String(100))
    apartments = relationship("Apartment", viewonly=True)
    prospects = relationship("Prospect", viewonly=True)


class Apartment(OwnedRecord):
    __tablename__ = "apartments"
    __table_args__ = owned_constraints(
        UniqueConstraint("property_id", "unit_label"),
        CheckConstraint("monthly_rent_cents >= 0 AND bedrooms >= 0"),
        choices("availability", ("AVAILABLE", "UNAVAILABLE")),
    )
    unit_label: Mapped[str] = mapped_column(String(20))
    monthly_rent_cents: Mapped[int] = mapped_column(Integer)
    bedrooms: Mapped[int] = mapped_column(Integer)
    pets_allowed: Mapped[bool] = mapped_column(Boolean, default=False)
    availability: Mapped[str] = mapped_column(String(16), default="AVAILABLE")
    version: Mapped[int] = mapped_column(Integer, default=0)
    residents = relationship("Resident", viewonly=True)


class Prospect(OwnedRecord):
    __tablename__ = "prospects"
    __table_args__ = owned_constraints(
        CheckConstraint("budget_cents >= 0 AND required_bedrooms >= 0"),
        ForeignKeyConstraint(
            ["interested_apartment_id", "property_id"], ["apartments.id", "apartments.property_id"]
        ),
    )
    display_name: Mapped[str] = mapped_column(String(100))
    budget_cents: Mapped[int] = mapped_column(Integer)
    required_bedrooms: Mapped[int] = mapped_column(Integer)
    pets_required: Mapped[bool] = mapped_column(Boolean, default=False)
    interested_apartment_id: Mapped[str | None] = mapped_column(String(36))
    version: Mapped[int] = mapped_column(Integer, default=0)
    interested_apartment = relationship("Apartment", viewonly=True)


class Resident(OwnedRecord):
    __tablename__ = "residents"
    __table_args__ = owned_constraints(
        UniqueConstraint("id", "apartment_id", "property_id"),
        ForeignKeyConstraint(
            ["apartment_id", "property_id"], ["apartments.id", "apartments.property_id"]
        ),
    )
    apartment_id: Mapped[str] = mapped_column(String(36))
    display_name: Mapped[str] = mapped_column(String(100))
    version: Mapped[int] = mapped_column(Integer, default=0)
    apartment = relationship("Apartment", viewonly=True)
