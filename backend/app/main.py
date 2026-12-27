"""Application entry point: startup order, middleware and routes."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app import __version__
from app.api import api_router
from app.core.config import get_config
from app.core.errors import install_error_handlers
from app.core.logging import setup_logging
from app.database.fts import ensure_index
from app.database.migrate import upgrade_to_head
from app.database.session import get_engine, session_scope
from app.models import ContentItem, Source, SystemSetting
from app.scheduler.scheduler import Scheduler
from app.services.analysis import AnalysisWorker
from app.services.collection import CollectionManager
from app.services.ollama import OllamaClient
from app.services.sources import seed_default_sources
from app.services.topics import sync_topics

log = logging.getLogger("siftline")


def prepare_database() -> None:
    config = get_config()
    upgrade_to_head()
    ensure_index(get_engine())
    with session_scope() as db:
        sync_topics(db)
        # Only on the very first start, so deleting every source is respected.
        if db.get(SystemSetting, "initialised") is None:
            db.add(SystemSetting(key="initialised", value=True))
            if not db.scalar(select(func.count(Source.id))):
                seed_default_sources(db)
    if config.demo:
        from app.demo import seed_demo

        with session_scope() as db:
            if not db.scalar(select(func.count(ContentItem.id))):
                seed_demo(db)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    config = get_config()
    setup_logging(config.log_level, config.data_dir)
    prepare_database()
    app.state.ollama = OllamaClient()
    app.state.collection = CollectionManager()
    app.state.analysis = AnalysisWorker(app.state.ollama)
    app.state.scheduler = Scheduler(app.state.collection, app.state.analysis)
    app.state.collection.start()
    app.state.analysis.start()
    # Demo data must stay exactly as labelled, so nothing is collected on a schedule there.
    if config.scheduler_enabled and not config.demo:
        app.state.scheduler.start()
    log.info("Siftline %s is ready%s", __version__, " (demo data)" if config.demo else "")
    try:
        yield
    finally:
        app.state.scheduler.stop()
        app.state.analysis.stop()
        app.state.collection.stop()
        app.state.ollama.close()
        log.info("Siftline stopped")


def create_app() -> FastAPI:
    config = get_config()
    app = FastAPI(
        title="Siftline API", version=__version__, lifespan=lifespan,
        description="The internet, distilled into insight. A local, single-user research API.",
    )
    install_error_handlers(app)

    @app.middleware("http")
    async def block_foreign_writes(request: Request, call_next):
        """There is no login, so stop other websites open in the browser from changing data here."""
        origin = request.headers.get("origin")
        if request.method not in ("GET", "HEAD", "OPTIONS") and origin:
            own = f"{request.url.scheme}://{request.headers.get('host', '')}"
            if origin not in config.origin_list and origin != own:
                return JSONResponse(
                    {"error": {"code": "forbidden_origin", "message": "This site may not change Siftline data.", "details": None}},
                    status_code=403,
                )
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    app.add_middleware(
        CORSMiddleware, allow_origins=config.origin_list, allow_methods=["*"], allow_headers=["Content-Type"]
    )
    # Rejects requests for unexpected hostnames, which defeats DNS rebinding.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=config.host_list)
    app.include_router(api_router)
    return app


app = create_app()
