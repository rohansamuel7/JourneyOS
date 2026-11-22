from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from uuid import uuid4

from sqlalchemy import CheckConstraint, Integer, String, inspect, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.models import Base, Property
from app.models.base import UTCDateTime, utcnow
from app.repositories.database import create_sqlite_engine
from app.repositories.maintenance_schema import extend_maintenance_schema
from app.repositories.offer_schema import extend_offer_schema
from app.repositories.scope import Scope


class StoreInfo(Base):
    __tablename__ = "store_info"
    __table_args__ = (
        CheckConstraint("id=1 AND schema_version=1"),
        CheckConstraint("dataset_kind IN ('DEMO','EVALUATION')"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    schema_version: Mapped[int] = mapped_column(Integer, default=1)
    dataset_id: Mapped[str] = mapped_column(String(36))
    dataset_kind: Mapped[str] = mapped_column(String(16))
    seeded_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class DataStore:
    def __init__(self, database_url: str):
        self.engine = create_sqlite_engine(database_url)
        self.dataset_id = ""
        self.dataset_kind = ""

    def initialize(self, kind: str = "DEMO") -> None:
        if kind not in {"DEMO", "EVALUATION"}:
            raise ValueError("Unsupported synthetic dataset kind.")
        database = self.engine.url.database
        if database and database != ":memory:":
            Path(database).resolve().parent.mkdir(parents=True, exist_ok=True)
        # The schema and its identity must survive or roll back as one unit.
        with self.engine.execution_options(sqlite_write=True).begin() as connection:
            tables = inspect(connection).get_table_names()
            if tables and "store_info" not in tables:
                raise ValueError(
                    "Existing database has no supported schema identity; no changes made."
                )
            info = None
            if "store_info" in tables:
                info = connection.execute(select(StoreInfo)).mappings().first()
                if not info or info["schema_version"] != 1 or info["dataset_kind"] != kind:
                    raise ValueError("Incompatible schema or dataset kind; startup stopped.")
            Base.metadata.create_all(connection)
            extend_offer_schema(connection)
            extend_maintenance_schema(connection)
            dataset_id = info["dataset_id"] if info else str(uuid4())
            if not info:
                connection.execute(
                    StoreInfo.__table__.insert().values(
                        id=1, schema_version=1, dataset_id=dataset_id, dataset_kind=kind
                    )
                )
            invalid = connection.scalar(
                select(Property.id).where(
                    (Property.dataset_id != dataset_id) | (Property.dataset_kind != kind)
                )
            )
            if invalid:
                raise ValueError("Database contains inconsistent dataset ownership.")
        self.dataset_id, self.dataset_kind = dataset_id, kind

    def seed(self, property_ids: tuple[str, ...], anchor: datetime | None = None) -> bool:
        from app.seed import seed_demo

        with self.session(write=True) as session:
            info = session.get(StoreInfo, 1)
            if info.seeded_at is not None:
                return False
            if session.scalar(select(Property.id).limit(1)):
                raise ValueError("Refusing to merge seed records into a nonempty store.")
            anchor = anchor or utcnow()
            seed_demo(session, self.scope(property_ids), anchor)
            info.seeded_at = anchor
        return True

    def scope(self, property_ids: tuple[str, ...]) -> Scope:
        return Scope(self.dataset_id, self.dataset_kind, property_ids)

    @contextmanager
    def session(
        self, write: bool = False, remaining_seconds: float | None = None
    ) -> Iterator[Session]:
        with (
            Session(
                self.engine.execution_options(
                    sqlite_write=write, sqlite_remaining_seconds=remaining_seconds
                ),
                expire_on_commit=False,
            ) as session,
            session.begin(),
        ):
            yield session

    def close(self) -> None:
        self.engine.dispose()
