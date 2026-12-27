import time

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import DB, Analysis, Ollama
from app.core.errors import AIUnavailable
from app.models import ContentItem
from app.schemas.content import ItemOut
from app.schemas.system import AIStatus, LoadedModel, ModelInfo, ModelTest, QueueCounts, QueueIn, QueueOut
from app.services import analysis
from app.services.content import get_item, to_out
from app.services.ollama import START_HINT, ModelError
from app.services.settings import load_settings

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status", response_model=AIStatus)
def ai_status(db: DB, client: Ollama):
    """Whether Ollama is reachable, which models are installed, and the analysis queue."""
    settings = load_settings(db)
    status = client.status()
    primary, fallback = status.has(settings.ai_model), status.has(settings.ai_fallback_model)
    active = settings.ai_model if primary else settings.ai_fallback_model if fallback else None
    if not settings.ai_enabled:
        state, message = "disabled", "AI is turned off. Collection, search and trends still work."
    elif not status.reachable:
        state, message = "offline", START_HINT
    elif not active:
        state = "model_missing"
        message = f"Ollama is running, but {settings.ai_model} is not installed. Run “ollama pull {settings.ai_model}”."
    else:
        state = "ready"
        message = f"{active} is ready." if primary else f"{settings.ai_model} is not installed, so {active} is used."
    counts = dict(db.execute(
        select(ContentItem.ai_status, func.count(ContentItem.id)).group_by(ContentItem.ai_status)
    ).tuples().all())
    return AIStatus(
        state=state, message=message, version=status.version, active_model=active,
        primary_model=settings.ai_model, fallback_model=settings.ai_fallback_model,
        primary_installed=primary, fallback_installed=fallback,
        models=[ModelInfo(**m) for m in status.models], loaded=[LoadedModel(**m) for m in status.loaded],
        busy=client.busy, queue=QueueCounts(**{k: counts.get(k, 0) for k in QueueCounts.model_fields}),
    )


def _require_ai(db, client) -> None:
    settings = load_settings(db)
    if not settings.ai_enabled:
        raise AIUnavailable("AI is turned off in Settings.", code="ai_disabled")
    client.choose_models(settings.ai_model, settings.ai_fallback_model)


@router.post("/analyse/{item_id}", response_model=ItemOut, status_code=202)
def analyse_item(item_id: int, db: DB, client: Ollama, worker: Analysis):
    """Queue one item for analysis, or analyse it again if it already has a summary."""
    item = get_item(db, item_id)
    _require_ai(db, client)
    analysis.request_analysis(db, item)
    db.commit()
    worker.wake()
    return to_out(item)


@router.post("/queue", response_model=QueueOut, status_code=202)
def queue_batch(body: QueueIn, db: DB, client: Ollama, worker: Analysis):
    """Queue the newest items that have not been analysed yet."""
    _require_ai(db, client)
    count = analysis.queue_pending(db, body.limit)
    db.commit()
    worker.wake()
    return QueueOut(queued=count)


@router.delete("/queue", response_model=QueueOut)
def clear_queue(db: DB):
    """Stop after the current item. Waiting items go back to pending."""
    waiting = db.scalar(select(func.count(ContentItem.id)).where(ContentItem.ai_status == "queued")) or 0
    analysis.AnalysisWorker.release_queue(db)
    db.commit()
    return QueueOut(queued=waiting)


@router.post("/test", response_model=ModelTest)
def test_model(db: DB, client: Ollama):
    """Run a tiny prompt to confirm the selected model answers."""
    settings = load_settings(db)
    model = client.choose_models(settings.ai_model, settings.ai_fallback_model)[0]
    db.rollback()
    schema = {"type": "object", "properties": {"reply": {"type": "string"}}, "required": ["reply"]}
    started = time.monotonic()
    try:
        client.generate_json(model, [{"role": "user", "content": 'Reply with JSON: {"reply": "ready"}'}], schema, 60)
        ok, message = True, f"{model} answered."
    except ModelError as exc:
        ok, message = False, str(exc)
    return ModelTest(ok=ok, model=model, message=message, duration_ms=round((time.monotonic() - started) * 1000))
