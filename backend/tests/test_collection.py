import threading

import httpx
from sqlalchemy import func, select

from app.models import CollectionJob, ContentItem, Source
from app.services.collection import CollectionManager, store_items
from app.services.topics import classify
from tests.conftest import fake_fetcher, make_item, rss
from tests.helpers import wait_for

LONG = "This article explains how the new database engine stores its pages on disk. " * 5


def count(db):
    return db.scalar(select(func.count(ContentItem.id)))


def test_an_article_regains_its_structure_when_collected_again(db, source):
    words = "Install it and read the manual before the first run. " * 5
    store_items(db, source, [make_item("Guide", content=f"Setup\n\n{words}")])
    again = store_items(db, source, [make_item("Guide", content=f"## Setup\n\n{words}")])
    assert (again.updated, count(db)) == (1, 1)
    assert db.scalar(select(ContentItem)).content.startswith("## Setup")
    assert store_items(db, source, [make_item("Guide", content=f"## Setup\n\n{words}")]).updated == 0


def test_duplicates_by_url_and_by_text(db, source):
    items = [
        make_item("First", content=LONG),
        make_item("First again", url="http://www.example.com/first?utm_source=rss"),
        make_item("FIRST", url="https://mirror.example.org/copy", content=LONG),
    ]
    result = store_items(db, source, items)
    assert (result.created, result.duplicates, count(db)) == (1, 2, 1)
    again = store_items(db, source, items[:1])
    assert (again.created, again.updated, again.duplicates) == (0, 0, 1)


def test_known_items_get_fresh_numbers_without_a_second_row(db, source):
    store_items(db, source, [make_item("Repo", extra={"stars": 10})])
    result = store_items(db, source, [make_item("Repo", extra={"stars": 99})])
    assert (result.created, result.updated) == (0, 1)
    assert db.scalar(select(ContentItem)).extra["stars"] == 99


def test_another_source_type_cannot_overwrite_an_item(db, source):
    store_items(db, source, [make_item("Shared", content=LONG)])
    other = Source(name="HN", type="hackernews", url="", config={})
    db.add(other)
    db.flush()
    result = store_items(db, other, [make_item("Shared", content="", extra={"score": 5})])
    assert result.duplicates == 1
    assert db.scalar(select(ContentItem)).content == LONG.strip()


def test_rule_based_topics():
    assert classify("Show HN: An open-source coding agent for your terminal")[0] == "ai-agents"
    assert classify("A paper", categories=["cs.RO", "cs.CV"])[:2] == ["robotics", "computer-vision"]
    assert classify("Notes from my holiday") == []


def run(db, source, handler) -> CollectionJob:
    manager = CollectionManager(fake_fetcher(handler))
    manager.start()
    job_id, _ = manager.enqueue(source.id, "manual")
    manager._pool.shutdown(wait=True)
    db.expire_all()
    return db.get(CollectionJob, job_id)


def test_job_records_its_result(db, source):
    job = run(db, source, lambda _: rss(("A", "https://example.com/a", "x"), ("B", "https://example.com/b", "y")))
    assert (job.status, job.fetched, job.created) == ("succeeded", 2, 2)
    db.refresh(source)
    assert source.last_success_at and source.last_error is None


def test_failed_job_keeps_the_reason_and_the_worker_alive(db, source):
    job = run(db, source, lambda _: httpx.Response(404))
    assert job.status == "failed" and "404" in job.error
    db.refresh(source)
    assert source.last_error == job.error and source.last_run_at and source.last_success_at is None


def test_the_same_source_is_never_queued_twice(db, source):
    release = threading.Event()

    def slow(_):
        release.wait(5)
        return rss(("A", "https://example.com/a", "x"))

    manager = CollectionManager(fake_fetcher(slow))
    manager.start()
    first, new = manager.enqueue(source.id, "manual")
    second, new_again = manager.enqueue(source.id, "scheduled")
    release.set()
    assert new and not new_again and first == second
    wait_for(lambda: manager.enqueue(source.id, "manual")[1])  # allowed again once finished
    manager.stop()


def test_interrupted_jobs_are_closed_on_start(db, source):
    for status in ("running", "queued"):
        db.add(CollectionJob(
            source_id=source.id, source_name="x", source_type="rss", trigger="manual", status=status,
        ))
    db.commit()
    manager = CollectionManager(fake_fetcher(lambda _: httpx.Response(404)))
    manager.start()
    manager.stop()
    db.expire_all()
    assert db.scalars(select(CollectionJob.status)).all() == ["failed"]
