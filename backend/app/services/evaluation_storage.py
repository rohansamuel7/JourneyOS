from datetime import timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select

from app.contracts.evaluations import EvaluationAssertion, EvaluationDetail
from app.models import EvaluationResult, EvaluationRun
from app.repositories.store import DataStore, StoreInfo
from app.services.errors import DomainError

INPUT_ASSERTION = "RUN_INPUT"


def evaluation_directory(demo_store):
    database = demo_store.engine.url.database
    parent = (
        Path(database).resolve().parent
        if database and database != ":memory:"
        else Path(".cache").resolve()
    )
    return parent / "evaluations" / demo_store.dataset_id


def evaluation_id(demo_store, event_id):
    return str(uuid5(NAMESPACE_URL, demo_store.dataset_id + ":evaluation:" + event_id))


def evaluation_path(demo_store, identifier):
    identifier = str(UUID(identifier))
    return evaluation_directory(demo_store) / (identifier + ".sqlite3")


def open_evaluation(path):
    if not path.is_file() or path.is_symlink():
        raise DomainError("RESOURCE_NOT_FOUND", "Evaluation not found.", 404)
    store = DataStore("sqlite:///" + path.as_posix())
    try:
        with store.session() as session:
            info = session.get(StoreInfo, 1)
            if not info or info.dataset_kind != "EVALUATION" or info.schema_version != 1:
                raise DomainError("INVALID_DATA", "Evaluation store is incompatible.", 503)
            store.dataset_id, store.dataset_kind = info.dataset_id, info.dataset_kind
        return store
    except Exception:
        store.close()
        raise


def result_record(scope, run, assertion_id, expected, actual, *, refs=None, error=None):
    return EvaluationResult(
        **scope.values(run.property_id),
        evaluation_run_id=run.id,
        assertion_id=assertion_id,
        passed=error is None and expected == actual,
        expected_json=expected,
        actual_json=actual,
        evidence_refs_json=refs or [],
        error_code=error if error else None if expected == actual else "ASSERTION_FAILED",
    )


def detail_from_store(store, scope, identifier, *, clock):
    with store.session(write=True) as session:
        run = scope.get(session, EvaluationRun, identifier)
        if run.status == "RUNNING" and clock() >= run.started_at + timedelta(seconds=60):
            session.add(
                result_record(
                    scope,
                    run,
                    "RUN_TIMEOUT",
                    {"completed": True},
                    {"completed": False},
                    error="RUN_TIMEOUT",
                )
            )
            run.status, run.ended_at = "FAILED", clock()
        results = session.scalars(
            select(EvaluationResult)
            .where(EvaluationResult.evaluation_run_id == run.id, *scope.filters(EvaluationResult))
            .order_by(EvaluationResult.assertion_id)
        ).all()
        metadata = next(
            item.actual_json for item in results if item.assertion_id == INPUT_ASSERTION
        )
        assertions = [item for item in results if item.assertion_id != INPUT_ASSERTION]
        return EvaluationDetail(
            id=run.id,
            event_id=metadata["event_id"],
            scenario=run.scenario,
            mode=run.mode,
            status=run.status,
            fixture_version=run.fixture_version,
            policy_version=run.policy_version,
            started_at=run.started_at,
            ended_at=run.ended_at,
            passed=sum(item.passed for item in assertions),
            total=len(assertions),
            comparison=metadata.get("comparison", "WORKFLOWS"),
            inputs=metadata["inputs"],
            results=[
                EvaluationAssertion.model_validate(
                    {
                        "id": item.id,
                        "assertion_id": item.assertion_id,
                        "passed": item.passed,
                        "expected_json": item.expected_json,
                        "actual_json": item.actual_json,
                        "evidence_refs_json": item.evidence_refs_json,
                        "error_code": item.error_code,
                    }
                )
                for item in assertions
            ],
        )


def saved_evaluation(demo_store, property_ids, identifier, *, clock):
    store = open_evaluation(evaluation_path(demo_store, identifier))
    try:
        return detail_from_store(store, store.scope(property_ids), identifier, clock=clock)
    finally:
        store.close()
