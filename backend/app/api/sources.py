from fastapi import APIRouter
from pydantic import ValidationError
from sqlalchemy import func, select

from app.api.deps import DB, Collection, PageNumber, PageSize
from app.connectors import CONNECTORS
from app.core.errors import AppError
from app.models import CollectionJob, ContentItem, SavedItem, Source, UserNote
from app.scheduler.scheduler import next_run
from app.schemas.common import Message, Page
from app.schemas.sources import (
    CollectOut, FeedCheckIn, FeedCheckOut, JobOut, SourceIn, SourceOut, SourcePatch,
)
from app.services import sources as service
from app.services.collection import ACTIVE
from app.services.settings import load_settings

router = APIRouter(tags=["sources"])


def _serialise(db, rows: list[Source]) -> list[SourceOut]:
    counts = dict(db.execute(
        select(ContentItem.source_id, func.count(ContentItem.id)).group_by(ContentItem.source_id)
    ).tuples().all())
    active = dict(db.execute(
        select(CollectionJob.source_id, CollectionJob.status).where(CollectionJob.status.in_(ACTIVE))
    ).tuples().all())
    return [
        SourceOut(
            id=s.id, name=s.name, type=s.type, url=service.source_url(s), config=s.config,
            enabled=s.enabled, interval_minutes=s.interval_minutes, created_at=s.created_at,
            last_run_at=s.last_run_at, last_success_at=s.last_success_at, last_error=s.last_error,
            next_run_at=next_run(s), item_count=counts.get(s.id, 0), active_job=active.get(s.id),
        )
        for s in rows
    ]


def _validated_config(type_: str, config: dict) -> dict:
    try:
        return CONNECTORS[type_].config_model.model_validate(config).model_dump()
    except ValidationError as exc:
        error = exc.errors()[0]
        field = str(error["loc"][0]).replace("_", " ") if error["loc"] else "options"
        raise AppError(
            f"{field}: {error['msg'].removeprefix('Value error, ')}", code="invalid_config", status=422
        ) from exc


@router.get("/sources", response_model=list[SourceOut])
def list_sources(db: DB):
    return _serialise(db, list(db.scalars(select(Source).order_by(Source.type, Source.name))))


@router.post("/sources", response_model=SourceOut, status_code=201)
def create_source(body: SourceIn, db: DB):
    """Add a source. Feed addresses are read once to confirm they work."""
    interval = body.interval_minutes or max(
        load_settings(db).default_interval_minutes, CONNECTORS[body.type].min_interval_minutes
    )
    service.check_interval(body.type, interval)
    config = _validated_config(body.type, body.config)
    url = ""
    if body.type == "rss":
        if not body.url.strip():
            raise AppError("Enter the feed's address.", code="missing_url", status=422)
        service.check_unique(db, body.name, "", "", {})
        url = service.check_feed(body.url).url
    service.check_unique(db, body.name, body.type, url, config)
    source = Source(
        name=body.name, type=body.type, url=url, config=config, enabled=body.enabled, interval_minutes=interval
    )
    db.add(source)
    db.commit()
    return _serialise(db, [source])[0]


@router.post("/sources/check-feed", response_model=FeedCheckOut)
def check_feed(body: FeedCheckIn):
    """Test a feed address without saving it. Web pages that advertise a feed also work."""
    info = service.check_feed(body.url)
    return FeedCheckOut(url=info.url, title=info.title, entries=info.entries)


@router.patch("/sources/{source_id}", response_model=SourceOut)
def update_source(source_id: int, body: SourcePatch, db: DB):
    source = service.get_source(db, source_id)
    name = body.name or source.name
    config = source.config if body.config is None else _validated_config(source.type, body.config)
    url = source.url
    if body.interval_minutes is not None:
        service.check_interval(source.type, body.interval_minutes)
        source.interval_minutes = body.interval_minutes
    if source.type == "rss" and body.url is not None and body.url.strip() != source.url:
        url = service.check_feed(body.url).url
    if body.name is not None or body.config is not None or url != source.url:
        service.check_unique(db, name, source.type, url, config, ignore=source.id)
    if name != source.name:
        # Items carry a copy of the name, so keep the labels in step.
        db.query(ContentItem).filter(ContentItem.source_id == source.id).update({"source_name": name})
    source.name, source.config, source.url = name, config, url
    if body.enabled is not None:
        source.enabled = body.enabled
    db.commit()
    return _serialise(db, [source])[0]


@router.delete("/sources/{source_id}", response_model=Message)
def delete_source(source_id: int, db: DB, delete_items: bool = False):
    """Remove a source. Its items stay unless delete_items is set; saved and noted items always stay."""
    source = service.get_source(db, source_id)
    removed = 0
    if delete_items:
        removed = (
            db.query(ContentItem)
            .filter(
                ContentItem.source_id == source.id,
                ContentItem.id.not_in(select(SavedItem.content_id)),
                ContentItem.id.not_in(select(UserNote.content_id)),
            )
            .delete(synchronize_session=False)
        )
    db.delete(source)
    db.commit()
    return Message(message=f"Deleted “{source.name}”" + (f" and {removed} items." if delete_items else "."))


@router.post("/sources/{source_id}/collect", response_model=CollectOut, status_code=202)
def collect_source(source_id: int, db: DB, manager: Collection):
    service.get_source(db, source_id)
    job_id, new = manager.enqueue(source_id, "manual")
    return CollectOut(queued=int(new), already_running=int(not new), job_ids=[job_id])


@router.post("/collection/run", response_model=CollectOut, status_code=202, tags=["collection"])
def collect_all(db: DB, manager: Collection):
    """Collect every enabled source now."""
    ids = list(db.scalars(select(Source.id).where(Source.enabled).order_by(Source.id)))
    if not ids:
        raise AppError("No sources are enabled. Turn one on in Sources first.", code="no_sources", status=409)
    db.rollback()  # release the read snapshot before the manager writes
    results = [manager.enqueue(i, "manual") for i in ids]
    new = sum(n for _, n in results)
    return CollectOut(queued=new, already_running=len(results) - new, job_ids=[j for j, _ in results])


@router.get("/collection/jobs", response_model=Page[JobOut], tags=["collection"])
def list_jobs(
    db: DB, source_id: int | None = None, status: str | None = None,
    page: PageNumber = 1, page_size: PageSize = 20,
):
    query = select(CollectionJob)
    if source_id is not None:
        query = query.where(CollectionJob.source_id == source_id)
    if status:
        query = query.where(CollectionJob.status == status)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(CollectionJob.id.desc()).offset((page - 1) * page_size).limit(page_size))
    return Page[JobOut](items=[JobOut.model_validate(r) for r in rows], total=total, page=page, page_size=page_size)
