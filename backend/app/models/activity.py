from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import OwnedRecord, UTCDateTime, choices, owned_constraints, utcnow


class AgentRun(OwnedRecord):
    __tablename__ = "agent_runs"
    __table_args__ = owned_constraints(
        UniqueConstraint("interaction_id"),
        ForeignKeyConstraint(
            ["interaction_id", "property_id"], ["interactions.id", "interactions.property_id"]
        ),
        choices("status", ("RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "TIMED_OUT")),
    )
    interaction_id: Mapped[str] = mapped_column(String(36))
    status: Mapped[str] = mapped_column(String(16), default="RUNNING")
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    deadline_at: Mapped[datetime] = mapped_column(UTCDateTime)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    needs_review: Mapped[bool] = mapped_column(Boolean, default=False)
    partial_effects: Mapped[bool] = mapped_column(Boolean, default=False)
    evidence_json: Mapped[list] = mapped_column(JSON, default=list)
    decision_summary_json: Mapped[dict] = mapped_column(JSON, default=dict)
    reply_text: Mapped[str | None] = mapped_column(String(4000))
    limits_json: Mapped[dict] = mapped_column(JSON, default=dict)
    usage_json: Mapped[dict] = mapped_column(JSON, default=dict)
    latency_ms: Mapped[int | None] = mapped_column(Integer)
    error_code: Mapped[str | None] = mapped_column(String(64))
    policy_version: Mapped[str] = mapped_column(String(32), default="mvp-1")


class AuditEvent(OwnedRecord):
    __tablename__ = "audit_events"
    __table_args__ = owned_constraints(
        UniqueConstraint("journey_id", "sequence"),
        UniqueConstraint("effect_key"),
        ForeignKeyConstraint(
            ["journey_id", "property_id"], ["journeys.id", "journeys.property_id"]
        ),
        ForeignKeyConstraint(
            ["interaction_id", "property_id"], ["interactions.id", "interactions.property_id"]
        ),
        ForeignKeyConstraint(
            ["run_id", "property_id"], ["agent_runs.id", "agent_runs.property_id"]
        ),
        CheckConstraint("sequence > 0"),
        choices("actor_kind", ("POLICY", "AGENT", "OPERATOR")),
    )
    journey_id: Mapped[str | None] = mapped_column(String(36), index=True)
    interaction_id: Mapped[str] = mapped_column(String(36))
    run_id: Mapped[str | None] = mapped_column(String(36))
    sequence: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(32))
    actor_kind: Mapped[str] = mapped_column(String(16), default="POLICY")
    tool_name: Mapped[str | None] = mapped_column(String(64))
    sanitized_arguments_json: Mapped[dict] = mapped_column(JSON, default=dict)
    result_json: Mapped[dict] = mapped_column(JSON, default=dict)
    evidence_refs_json: Mapped[list] = mapped_column(JSON, default=list)
    from_state: Mapped[str | None] = mapped_column(String(24))
    to_state: Mapped[str | None] = mapped_column(String(24))
    effect_key: Mapped[str | None] = mapped_column(String(200))
    occurred_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class EvaluationRun(OwnedRecord):
    __tablename__ = "evaluation_runs"
    __table_args__ = owned_constraints(
        choices("scenario", ("A", "B", "C", "SUITE")),
        choices("mode", ("MOCK", "LIVE")),
        choices("status", ("RUNNING", "SUCCEEDED", "FAILED")),
        CheckConstraint("dataset_kind='EVALUATION'"),
    )
    scenario: Mapped[str] = mapped_column(String(8))
    fixture_version: Mapped[str] = mapped_column(String(32))
    mode: Mapped[str] = mapped_column(String(8), default="MOCK")
    status: Mapped[str] = mapped_column(String(16), default="RUNNING")
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    model_name: Mapped[str | None] = mapped_column(String(64))
    policy_version: Mapped[str] = mapped_column(String(32), default="mvp-1")
    results = relationship("EvaluationResult", viewonly=True)


class EvaluationResult(OwnedRecord):
    __tablename__ = "evaluation_results"
    __table_args__ = owned_constraints(
        ForeignKeyConstraint(
            ["evaluation_run_id", "property_id"],
            ["evaluation_runs.id", "evaluation_runs.property_id"],
        ),
        UniqueConstraint("evaluation_run_id", "assertion_id"),
        CheckConstraint("dataset_kind='EVALUATION'"),
    )
    evaluation_run_id: Mapped[str] = mapped_column(String(36))
    assertion_id: Mapped[str] = mapped_column(String(64))
    passed: Mapped[bool] = mapped_column(Boolean)
    expected_json: Mapped[dict] = mapped_column(JSON, default=dict)
    actual_json: Mapped[dict] = mapped_column(JSON, default=dict)
    evidence_refs_json: Mapped[list] = mapped_column(JSON, default=list)
    error_code: Mapped[str | None] = mapped_column(String(64))
