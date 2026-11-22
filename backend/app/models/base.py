from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKeyConstraint, String, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, declared_attr, mapped_column, relationship
from sqlalchemy.types import TypeDecorator


def utcnow() -> datetime:
    return datetime.now(UTC)


class UTCDateTime(TypeDecorator):
    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Timestamp must include a UTC offset.")
        return value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value, dialect):
        return value.replace(tzinfo=UTC) if value is not None else None


class Base(DeclarativeBase):
    pass


class Record(Base):
    __abstract__ = True
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    dataset_id: Mapped[str] = mapped_column(String(36), nullable=False)
    dataset_kind: Mapped[str] = mapped_column(String(12), nullable=False)


class OwnedRecord(Record):
    __abstract__ = True
    property_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)

    @declared_attr
    def property(cls):
        return relationship("Property", viewonly=True)


def choices(column: str, values: tuple[str, ...]) -> CheckConstraint:
    return CheckConstraint(f"{column} IN ({', '.join(repr(value) for value in values)})")


def owned_constraints(*extra):
    return (
        ForeignKeyConstraint(
            ["property_id", "dataset_id", "dataset_kind"],
            ["properties.id", "properties.dataset_id", "properties.dataset_kind"],
        ),
        UniqueConstraint("id", "property_id"),
        choices("dataset_kind", ("DEMO", "EVALUATION")),
        *extra,
    )
