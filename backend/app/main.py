"""FastAPI application entrypoint."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_v1_router
from app.config import settings
from app.models.schemas import HealthResponse
from app.services.store import DatasetStore

_UNSET = object()


def create_app(db_path: Path | str | None | object = _UNSET) -> FastAPI:
    resolved_db: Path | str | None = settings.db_path if db_path is _UNSET else db_path  # type: ignore[assignment]
    store = DatasetStore(db_path=resolved_db)
    store.load_demo(settings.demo_dir)

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        if application.state.store.get("demo") is None:
            application.state.store.load_demo(settings.demo_dir)
        yield

    application = FastAPI(
        title="Cross-Social Analytics API",
        version="0.2.0",
        description=(
            "Open-source cross-platform social media analytics engine for TikTok, "
            "YouTube Shorts, and Instagram."
        ),
        lifespan=lifespan,
    )
    application.state.store = store

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/health", response_model=HealthResponse, tags=["health"])
    def health() -> HealthResponse:
        return HealthResponse(datasets_loaded=application.state.store.count())

    application.include_router(api_v1_router)
    return application


app = create_app()
