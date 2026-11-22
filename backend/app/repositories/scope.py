from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.services.errors import DomainError


@dataclass(frozen=True)
class Scope:
    dataset_id: str
    dataset_kind: str
    property_ids: tuple[str, ...]

    def values(self, property_id: str) -> dict:
        self.require_property(property_id)
        return {
            "dataset_id": self.dataset_id,
            "dataset_kind": self.dataset_kind,
            "property_id": property_id,
        }

    def require_property(self, property_id: str) -> None:
        if property_id not in self.property_ids:
            raise DomainError("SCOPE_DENIED", "Property is outside the demo scope.", 403)

    def filters(self, model, property_id: str | None = None):
        if property_id is not None:
            self.require_property(property_id)
        return (
            model.dataset_id == self.dataset_id,
            model.dataset_kind == self.dataset_kind,
            model.property_id.in_((property_id,) if property_id else self.property_ids),
        )

    def get(self, session: Session, model, identifier: str):
        record = session.scalar(select(model).where(model.id == identifier, *self.filters(model)))
        if record is None:
            raise DomainError("RESOURCE_NOT_FOUND", "Record not found in the allowed scope.", 404)
        return record
