import asyncio
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse

from app.api.records import Access
from app.contracts.evaluations import (
    EvaluationDetail,
    EvaluationInput,
    EvaluationQuery,
    EvaluationSummary,
)
from app.contracts.records import Page
from app.services.evaluation_storage import saved_evaluation
from app.services.evaluations import execute_evaluation, list_evaluations

router = APIRouter(prefix="/api/v1", tags=["evaluations"])


@router.get("/evaluations", response_model=Page[EvaluationSummary])
def evaluations(query: Annotated[EvaluationQuery, Query()], request: Request, scope: Access):
    return list_evaluations(
        request.app.state.store, scope.property_ids, query, clock=request.app.state.clock
    )


@router.get("/evaluations/{evaluation_id}", response_model=EvaluationDetail)
def evaluation_detail(evaluation_id: UUID, request: Request, scope: Access):
    return saved_evaluation(
        request.app.state.store,
        scope.property_ids,
        str(evaluation_id),
        clock=request.app.state.clock,
    )


@router.post("/evaluations", response_model=EvaluationDetail, status_code=201)
def run_evaluation(body: EvaluationInput, request: Request, scope: Access):
    result, status = asyncio.run(
        execute_evaluation(
            request.app.state.store, scope.property_ids, body, clock=request.app.state.clock
        )
    )
    return JSONResponse(status_code=status, content=result.model_dump(mode="json"))
