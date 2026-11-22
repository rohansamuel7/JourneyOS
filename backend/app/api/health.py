from fastapi import APIRouter, HTTPException, Request

from app.contracts.foundation import HealthResponse

router = APIRouter(prefix="/api/v1", tags=["foundation"])


@router.get("/health", response_model=HealthResponse)
def get_health(request: Request) -> HealthResponse:
    if request.query_params:
        raise HTTPException(status_code=422, detail="Health accepts no query parameters.")
    return HealthResponse()
