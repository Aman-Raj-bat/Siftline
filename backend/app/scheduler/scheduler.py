"""APScheduler wiring.

Two light ticks run every minute. Each reads settings from the database, so interval
changes take effect without rescheduling anything, and a laptop that was asleep simply
collects whatever is due when it wakes.
"""

import logging
from datetime import datetime, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import select

from app.core.time import utcnow
from app.database.session import session_scope
from app.models import Source
from app.services.analysis import AnalysisWorker, queue_pending
from app.services.collection import CollectionManager
from app.services.settings import load_settings

log = logging.getLogger("siftline.scheduler")


def next_run(source: Source) -> datetime | None:
    if not source.enabled:
        return None
    if source.last_run_at is None:
        return source.created_at
    return source.last_run_at + timedelta(minutes=source.interval_minutes)


class Scheduler:
    def __init__(self, collection: CollectionManager, analysis: AnalysisWorker):
        self._collection = collection
        self._analysis = analysis
        self._last_batch: datetime | None = None
        self._scheduler: BackgroundScheduler | None = None

    @property
    def running(self) -> bool:
        return self._scheduler is not None and self._scheduler.running

    def start(self) -> None:
        scheduler = BackgroundScheduler(
            timezone="UTC", job_defaults={"coalesce": True, "max_instances": 1, "misfire_grace_time": 60}
        )
        soon = datetime.now().astimezone() + timedelta(seconds=5)
        scheduler.add_job(self.collect_due, "interval", minutes=1, id="collect", next_run_time=soon)
        scheduler.add_job(self.analyse_batch, "interval", minutes=1, id="analyse")
        scheduler.start()
        self._scheduler = scheduler

    def stop(self) -> None:
        if self._scheduler:
            self._scheduler.shutdown(wait=True)
            self._scheduler = None

    def collect_due(self) -> int:
        with session_scope() as db:
            if not load_settings(db).collection_enabled:
                return 0
            now = utcnow()
            due = [s.id for s in db.scalars(select(Source).where(Source.enabled)) if next_run(s) <= now]
        started = sum(self._collection.enqueue(source_id, "scheduled")[1] for source_id in due)
        if started:
            log.info("Queued %s scheduled collections", started)
        return started

    def analyse_batch(self) -> int:
        now = utcnow()
        with session_scope() as db:
            settings = load_settings(db)
            if not (settings.ai_enabled and settings.ai_auto_analyse):
                return 0
            interval = timedelta(minutes=settings.ai_batch_interval_minutes)
            if self._last_batch and now - self._last_batch < interval:
                return 0
            count = queue_pending(db, settings.ai_batch_size)
        if count:
            self._last_batch = now
            self._analysis.wake()
        return count
