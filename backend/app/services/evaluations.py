import asyncio
from datetime import timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.contracts.evaluations import EvaluationSummary
from app.contracts.records import Page
from app.models import EvaluationResult, EvaluationRun
from app.repositories.store import DataStore
from app.seed_ids import fixture_id
from app.services.errors import DomainError
from app.services.evaluation_scenarios import INPUTS, evaluate_scenario
from app.services.evaluation_storage import (
    INPUT_ASSERTION,
    detail_from_store,
    evaluation_directory,
    evaluation_id,
    evaluation_path,
    open_evaluation,
    result_record,
    saved_evaluation,
)
from app.services.live_workflow_evaluation import AI_INPUTS, evaluate_ai_case
from app.services.maintenance_triage import POLICY_VERSION


async def execute_evaluation(demo_store, property_ids, body, *, clock):
    demo_store.scope(property_ids).require_property(fixture_id("property:juniper"))
    identifier = evaluation_id(demo_store, body.event_id)
    path = evaluation_path(demo_store, identifier)
    if path.is_symlink():
        raise DomainError("INVALID_DATA", "Invalid evaluation store.", 503)
    store = DataStore("sqlite:///" + path.as_posix())
    try:
        store.initialize("EVALUATION")
        store.seed(property_ids, clock() - timedelta(minutes=5))
        scope = store.scope(property_ids)
        scenarios = ["A", "B", "C"] if body.scenario == "SUITE" else [body.scenario]
        inputs = INPUTS
        if body.comparison == "AI_OFFLINE":
            scenarios, inputs = list(AI_INPUTS), AI_INPUTS
        with store.session(write=True) as session:
            run = session.get(EvaluationRun, identifier)
            if run:
                metadata = session.scalar(
                    select(EvaluationResult.actual_json).where(
                        EvaluationResult.evaluation_run_id == run.id,
                        EvaluationResult.assertion_id == INPUT_ASSERTION,
                    )
                )
                if (run.scenario, run.mode, metadata.get("comparison", "WORKFLOWS")) != (
                    body.scenario,
                    body.mode,
                    body.comparison,
                ):
                    raise DomainError(
                        "IDEMPOTENCY_CONFLICT", "Event ID already has different input."
                    )
                is_new = False
            else:
                is_new = True
                run = EvaluationRun(
                    **scope.values(fixture_id("property:juniper")),
                    id=identifier,
                    scenario=body.scenario,
                    mode="MOCK",
                    status="RUNNING",
                    started_at=clock(),
                    fixture_version="mvp-seed-1",
                    policy_version=f"leasing-v1/{POLICY_VERSION}",
                )
                session.add(run)
                session.flush()
                metadata = {
                    **body.model_dump(mode="json"),
                    "inputs": [
                        {"scenario": scenario, "message": inputs[scenario]}
                        for scenario in scenarios
                    ],
                }
                session.add(result_record(scope, run, INPUT_ASSERTION, metadata, metadata))
        if not is_new:
            detail = detail_from_store(store, scope, identifier, clock=clock)
            return detail, 202 if detail.status == "RUNNING" else 200

        async def run_scenarios():
            for scenario in scenarios:
                scenario_path = path.parent / identifier / (scenario + ".sqlite3")
                source = DataStore("sqlite:///" + scenario_path.as_posix())
                try:
                    at = clock()
                    source.initialize("EVALUATION")
                    source.seed(property_ids, at - timedelta(minutes=5))
                    evaluator = (
                        evaluate_ai_case if body.comparison == "AI_OFFLINE" else evaluate_scenario
                    )
                    checks = await evaluator(source, source.scope(property_ids), scenario, at)
                    with store.session(write=True) as session:
                        current = scope.get(session, EvaluationRun, identifier)
                        if current.status != "RUNNING":
                            return
                        for check in checks:
                            session.add(
                                EvaluationResult(
                                    **scope.values(current.property_id),
                                    evaluation_run_id=current.id,
                                    **check,
                                )
                            )
                finally:
                    source.close()

        error = None
        try:
            await asyncio.wait_for(run_scenarios(), timeout=60)
        except TimeoutError:
            error = "RUN_TIMEOUT"
        except DomainError as failure:
            error = failure.code
        except Exception:
            # Persist a visible failed evaluation without reflecting provider/database details.
            error = "EVALUATION_ERROR"
        with store.session(write=True) as session:
            run = scope.get(session, EvaluationRun, identifier)
            if run.status == "RUNNING":
                if error:
                    session.add(
                        result_record(
                            scope,
                            run,
                            "EXECUTION",
                            {"completed": True},
                            {"completed": False},
                            error=error,
                        )
                    )
                results = session.scalars(
                    select(EvaluationResult).where(
                        EvaluationResult.evaluation_run_id == run.id,
                        EvaluationResult.assertion_id != INPUT_ASSERTION,
                    )
                ).all()
                run.status = (
                    "SUCCEEDED" if results and all(item.passed for item in results) else "FAILED"
                )
                run.ended_at = clock()
        return detail_from_store(store, scope, identifier, clock=clock), 201
    finally:
        store.close()


def list_evaluations(demo_store, property_ids, query, *, clock):
    directory = evaluation_directory(demo_store)
    paths = []
    if directory.exists():
        for path in directory.glob("*.sqlite3"):
            try:
                UUID(path.stem)
            except ValueError:
                continue
            try:
                store = open_evaluation(path)
            except OperationalError as error:
                # A check that is just starting, or was cut off then, has a file but no tables yet.
                if "no such table" in str(error.orig):
                    continue
                raise
            try:
                with store.session() as session:
                    identifiers = session.scalars(select(EvaluationRun.id).limit(2)).all()
                # Setup may commit before the run claim; such a file is not a started run.
                if not identifiers:
                    continue
                if identifiers != [path.stem]:
                    raise DomainError(
                        "INVALID_DATA", "Evaluation catalog identity is invalid.", 503
                    )
            finally:
                store.close()
            paths.append(path)
    paths.sort(key=lambda path: (path.stat().st_mtime_ns, path.name), reverse=True)
    selected = paths[query.offset : query.offset + query.limit]
    items = []
    for path in selected:
        detail = saved_evaluation(demo_store, property_ids, path.stem, clock=clock)
        items.append(
            EvaluationSummary.model_validate(detail.model_dump(exclude={"inputs", "results"}))
        )
    return Page(
        items=items,
        total=len(paths),
        limit=query.limit,
        offset=query.offset,
        has_more=query.offset + query.limit < len(paths),
    )
