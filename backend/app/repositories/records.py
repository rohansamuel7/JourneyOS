from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.contracts.records import CustomerView, Page


def customer_view(record, kind: str) -> CustomerView:
    values = {
        "id": record.id,
        "property_id": record.property_id,
        "kind": kind,
        "display_name": record.display_name,
    }
    if kind == "PROSPECT":
        values.update(
            budget_cents=record.budget_cents,
            required_bedrooms=record.required_bedrooms,
            pets_required=record.pets_required,
        )
    else:
        values["apartment_id"] = record.apartment_id
    return CustomerView(**values)


def page_records(session: Session, model, conditions, query, view, *, order_by=None):
    total = session.scalar(select(func.count()).select_from(model).where(*conditions))
    statement = select(model).where(*conditions).order_by(*(order_by or [model.id]))
    rows = session.scalars(statement.offset(query.offset).limit(query.limit)).all()
    items = [
        view.model_validate(row) if hasattr(view, "model_validate") else view(row) for row in rows
    ]
    return Page(
        items=items,
        total=total,
        limit=query.limit,
        offset=query.offset,
        has_more=query.offset + len(items) < total,
    )
