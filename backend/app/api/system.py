from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter
from sqlalchemy import func, select, text

from app import __version__
from app.api.deps import DB, Ollama, Schedule
from app.core.config import get_config
from app.core.time import utcnow
from app.database import fts
from app.models import CollectionJob, ContentItem, SavedItem, Source, UserNote
from app.scheduler.scheduler import next_run
from app.schemas.common import Message
from app.schemas.system import CleanupIn, CleanupOut, Notification, SystemStatus
from app.services.collection import ACTIVE
from app.services.settings import load_settings

router = APIRouter(prefix="/system", tags=["system"])


def _database_bytes(db) -> int:
    path = db.get_bind().url.database
    if db.get_bind().dialect.name != "sqlite" or not path or path == ":memory:":
        return 0
    return sum(p.stat().st_size for s in ("", "-wal") if (p := Path(path + s)).exists())


@router.get("/health", response_model=Message)
def health(db: DB):
    db.execute(text("SELECT 1"))
    return Message(message="ok")


@router.get("/status", response_model=SystemStatus)
def system_status(db: DB, scheduler: Schedule):
    settings = load_settings(db)
    upcoming = [r for s in db.scalars(select(Source).where(Source.enabled)) if (r := next_run(s))]
    automatic = scheduler.running and settings.collection_enabled
    return SystemStatus(
        version=__version__, demo=get_config().demo, database=db.get_bind().dialect.name,
        database_bytes=_database_bytes(db), search_engine="fts5" if fts.fts_available() else "basic",
        scheduler_running=scheduler.running, collection_enabled=settings.collection_enabled,
        next_collection_at=max(min(upcoming), utcnow()) if upcoming and automatic else None,
        active_jobs=db.scalar(select(func.count(CollectionJob.id)).where(CollectionJob.status.in_(ACTIVE))) or 0,
        items=db.scalar(select(func.count(ContentItem.id))) or 0,
        unread=db.scalar(select(func.count(ContentItem.id)).where(ContentItem.read_at.is_(None))) or 0,
        saved=db.scalar(select(func.count(SavedItem.id))) or 0,
    )


@router.get("/notifications", response_model=list[Notification])
def notifications(db: DB, client: Ollama):
    """Recent events worth knowing about, derived from job history and AI status."""
    since = utcnow() - timedelta(days=3)
    result: list[Notification] = []
    jobs = db.scalars(
        select(CollectionJob)
        .where(CollectionJob.finished_at >= since, (CollectionJob.status == "failed") | (CollectionJob.created > 0))
        .order_by(CollectionJob.finished_at.desc()).limit(15)
    )
    for job in jobs:
        failed = job.status == "failed"
        result.append(Notification(
            id=f"job-{job.id}", level="error" if failed else "success",
            title=f"{job.source_name} could not be collected" if failed
            else f"{job.created} new {'item' if job.created == 1 else 'items'} from {job.source_name}",
            detail=(job.error or "") if failed else f"{job.fetched} checked",
            href="/sources" if failed or job.source_id is None else f"/discover?source={job.source_id}",
            created_at=job.finished_at,
        ))
    if load_settings(db).ai_enabled and not client.status().reachable:
        result.insert(0, Notification(
            id="ai-offline", level="info", title="AI is unavailable",
            detail="Start Ollama to get summaries and research answers.", href="/settings", created_at=utcnow(),
        ))
    return result


@router.post("/data/cleanup", response_model=CleanupOut)
def cleanup(body: CleanupIn, db: DB):
    """Delete collected items older than N days. Saved and noted items are always kept."""
    cutoff = utcnow() - timedelta(days=body.older_than_days)
    deleted = (
        db.query(ContentItem)
        .filter(
            ContentItem.collected_at <= cutoff,
            ContentItem.id.not_in(select(SavedItem.content_id)),
            ContentItem.id.not_in(select(UserNote.content_id)),
        )
        .delete(synchronize_session=False)
    )
    db.commit()
    return CleanupOut(deleted=deleted)


@router.post("/data/rebuild-index", response_model=Message)
def rebuild_index(db: DB):
    """Recreate the full-text index from stored items."""
    if not fts.fts_available():
        return Message(message="FTS5 is unavailable here, so there is no index to rebuild.")
    fts.rebuild(db)
    db.commit()
    return Message(message="Search index rebuilt.")
