"""Runs collection jobs: fetch, normalise, de-duplicate, store, record the result.

Jobs run one at a time on a single worker thread. That keeps SQLite writes simple, keeps
the laptop responsive, and makes "never collect the same source twice at once" easy to
guarantee: a source with a queued or running job cannot be queued again.
"""

import logging
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.connectors import CONNECTORS, NormalisedItem
from app.core.config import get_config
from app.core.errors import Conflict
from app.core.net import Fetcher, FetchError
from app.core.text import extract_keywords, plain_text
from app.core.time import utcnow
from app.database.fts import index_items
from app.database.session import session_scope
from app.models import CollectionJob, ContentItem, Source
from app.services import topics as topic_service

log = logging.getLogger("siftline.collection")
ACTIVE = ("queued", "running")


@dataclass
class StoreResult:
    created: int = 0
    updated: int = 0
    duplicates: int = 0
    ids: list[int] = field(default_factory=list)


def store_items(db: Session, source: Source, items: list[NormalisedItem]) -> StoreResult:
    """Insert new items and refresh known ones.

    An item is known if its canonical URL matches, or if its content hash matches (the
    same text published at a different address).
    """
    result = StoreResult()
    urls = [i.canonical_url for i in items]
    hashes = [i.content_hash for i in items]
    known: dict[str, ContentItem] = {}
    for start in range(0, len(items), 200):  # stay well under SQLite's variable limit
        rows = db.scalars(
            select(ContentItem).where(
                ContentItem.canonical_url.in_(urls[start : start + 200])
                | ContentItem.content_hash.in_(hashes[start : start + 200])
            )
        )
        for row in rows:
            known[row.canonical_url] = known[row.content_hash] = row

    ids = topic_service.topic_ids(db)
    now = utcnow()
    new_rows: list[ContentItem] = []
    changed: list[ContentItem] = []
    for item in items:
        match = known.get(item.canonical_url) or known.get(item.content_hash)
        if match is not None:
            if match not in new_rows and _refresh(match, source, item):
                changed.append(match)
                result.updated += 1
            else:
                result.duplicates += 1
            continue
        keywords = extract_keywords(item.title, plain_text(item.content), item.tags)
        row = ContentItem(
            source_id=source.id, source_name=source.name, source_type=source.type,
            content_type=item.content_type, title=item.title, url=item.url,
            canonical_url=item.canonical_url, content_hash=item.content_hash,
            content=item.content, author=item.author, published_at=item.published_at,
            collected_at=now, activity_at=item.published_at or now, extra=item.extra,
            keywords=keywords, keywords_text=" ".join(keywords),
        )
        slugs = topic_service.classify(
            item.title, plain_text(item.content), item.tags, item.extra.get("categories")
        )
        row.topic_links = topic_service.make_links(slugs, ids, "rules")
        db.add(row)
        new_rows.append(row)
        known[item.canonical_url] = known[item.content_hash] = row
        result.created += 1
    db.flush()
    index_items(db, [r.id for r in new_rows + changed])
    result.ids = [r.id for r in new_rows]
    return result


def _refresh(row: ContentItem, source: Source, item: NormalisedItem) -> bool:
    """Update live numbers (stars, score) and edited text. Only the original source may."""
    if row.source_type != source.type or row.canonical_url != item.canonical_url:
        return False
    same_text = row.content_hash == item.content_hash and (not item.content or row.content == item.content)
    if row.extra == item.extra and same_text:
        return False
    row.extra = item.extra
    row.title = item.title
    if item.content:
        row.content = item.content
    row.content_hash = item.content_hash
    return True


class CollectionManager:
    def __init__(self, fetcher_factory: Callable[[], Fetcher] = Fetcher):
        self._fetcher_factory = fetcher_factory
        self._lock = threading.Lock()
        self._pool: ThreadPoolExecutor | None = None

    def start(self) -> None:
        # Leftovers from the app closing: runs that never began are dropped (their source is
        # still due, so it is queued again), and a run cut off midway is recorded as failed.
        with session_scope() as db:
            db.execute(delete(CollectionJob).where(CollectionJob.status == "queued"))
            db.execute(
                update(CollectionJob)
                .where(CollectionJob.status == "running")
                .values(status="failed", finished_at=utcnow(), error="Siftline was closed during this run.")
            )
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="collect")

    def stop(self) -> None:
        if self._pool:
            self._pool.shutdown(wait=True, cancel_futures=True)
            self._pool = None

    def enqueue(self, source_id: int, trigger: str) -> tuple[int, bool]:
        """Queue a source. Returns (job id, whether it is new)."""
        if get_config().demo:
            raise Conflict("Collection is off in demo mode, so that live items never mix with the samples.", code="demo_mode")
        with self._lock, session_scope() as db:
            existing = db.scalar(
                select(CollectionJob.id).where(
                    CollectionJob.source_id == source_id, CollectionJob.status.in_(ACTIVE)
                )
            )
            if existing:
                return existing, False
            source = db.get_one(Source, source_id)
            job = CollectionJob(
                source_id=source.id, source_name=source.name, source_type=source.type,
                trigger=trigger, status="queued",
            )
            db.add(job)
            db.flush()
            job_id = job.id
        if self._pool is None:
            raise RuntimeError("Collection manager is not running")
        self._pool.submit(self.run_job, job_id)
        return job_id, True

    def run_job(self, job_id: int) -> None:
        try:
            self._run(job_id)
        except Exception as exc:  # the worker must survive anything a source throws at it
            expected = isinstance(exc, FetchError)
            log.log(
                logging.WARNING if expected else logging.ERROR,
                "Collection job %s failed: %s", job_id, exc, exc_info=not expected,
            )
            message = str(exc) if expected else f"Unexpected error: {type(exc).__name__}. See the backend log."
            self._finish_failed(job_id, message)

    def _run(self, job_id: int) -> None:
        with session_scope() as db:
            job = db.get_one(CollectionJob, job_id)
            source = db.get(Source, job.source_id) if job.source_id else None
            if source is None:
                raise FetchError("The source was deleted before this run started.")
            job.status, job.started_at = "running", utcnow()
            type_, url, config = source.type, source.url, dict(source.config)

        # No database transaction is open while waiting on the network.
        with self._fetcher_factory() as fetcher:
            collected = CONNECTORS[type_].collect(fetcher, url, config)

        with session_scope() as db:
            job = db.get_one(CollectionJob, job_id)
            source = db.get(Source, job.source_id) if job.source_id else None
            if source is None:
                raise FetchError("The source was deleted during this run.")
            stored = store_items(db, source, collected.items)
            now = utcnow()
            job.fetched, job.invalid = collected.fetched, collected.invalid
            job.created, job.updated, job.duplicates = stored.created, stored.updated, stored.duplicates
            job.status, job.finished_at = "succeeded", now
            source.last_run_at = source.last_success_at = now
            source.last_error = None
            log.info(
                "%s: %s fetched, %s new, %s updated, %s duplicates, %s invalid",
                source.name, job.fetched, job.created, job.updated, job.duplicates, job.invalid,
            )

    @staticmethod
    def _finish_failed(job_id: int, message: str) -> None:
        with session_scope() as db:
            job = db.get(CollectionJob, job_id)
            if job is None:
                return
            job.status, job.finished_at, job.error = "failed", utcnow(), message
            source = db.get(Source, job.source_id) if job.source_id else None
            if source:
                source.last_run_at, source.last_error = utcnow(), message
