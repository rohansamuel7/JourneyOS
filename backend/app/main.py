from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.agent.model import MockModelAdapter
from app.agent.runtime_config import create_model_adapter
from app.api.activity import router as activity_router
from app.api.evaluations import router as evaluations_router
from app.api.health import router
from app.api.leasing import router as leasing_router
from app.api.maintenance import router as maintenance_router
from app.api.records import router as records_router
from app.config import Settings
from app.models.base import utcnow
from app.repositories.store import DataStore
from app.services.errors import DomainError


def create_app(settings: Settings | None = None, *, clock=utcnow) -> FastAPI:
    settings = settings or Settings.from_environment()
    store = DataStore(settings.database_url)

    @asynccontextmanager
    async def lifespan(application):
        try:
            store.initialize("DEMO")
            if settings.seed_demo:
                store.seed(settings.allowed_property_ids, clock() - timedelta(minutes=5))
            if settings.model_mode == "live":
                application.state.model_adapter = create_model_adapter(settings)
            yield
        finally:
            try:
                if settings.model_mode == "live":
                    adapter = application.state.model_adapter
                    try:
                        if hasattr(adapter, "client"):
                            await adapter.client.close()
                    finally:
                        if hasattr(adapter, "ledger"):
                            adapter.ledger.close()
            finally:
                store.close()

    application = FastAPI(title="JourneyOS API", version="0.1.0", lifespan=lifespan)
    application.state.settings = settings
    application.state.store = store
    application.state.clock = clock
    application.state.model_adapter = MockModelAdapter()
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
        allow_credentials=False,
    )
    application.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

    @application.middleware("http")
    async def reject_external_origins(request: Request, call_next):
        origin = request.headers.get("origin")
        if origin and origin != settings.frontend_origin:
            return JSONResponse(status_code=403, content={"detail": "Origin not allowed."})
        if request.method == "POST":
            if origin != settings.frontend_origin:
                return JSONResponse(status_code=403, content={"detail": "Origin required."})
            if (
                request.headers.get("content-type", "").split(";")[0].strip().lower()
                != "application/json"
            ):
                return JSONResponse(status_code=415, content={"detail": "JSON body required."})
        return await call_next(request)

    @application.exception_handler(RequestValidationError)
    async def safe_validation_error(request: Request, error: RequestValidationError):
        # Validation errors can contain submitted values; never reflect them.
        return JSONResponse(status_code=422, content={"detail": "Invalid request."})

    @application.exception_handler(DomainError)
    async def domain_error(request: Request, error: DomainError):
        return JSONResponse(
            status_code=error.status_code, content={"code": error.code, "detail": str(error)}
        )

    @application.exception_handler(SQLAlchemyError)
    async def storage_error(request: Request, error: SQLAlchemyError):
        return JSONResponse(
            status_code=503,
            content={
                "code": "STORAGE_UNAVAILABLE",
                "detail": "The local data store is unavailable.",
            },
        )

    application.include_router(router)
    application.include_router(activity_router)
    application.include_router(records_router)
    application.include_router(leasing_router)
    application.include_router(maintenance_router)
    application.include_router(evaluations_router)
    return application


app = create_app()
