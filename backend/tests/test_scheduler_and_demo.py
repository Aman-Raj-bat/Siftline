from datetime import timedelta

from sqlalchemy import func, select

from app.core.time import utcnow
from app.core.config import get_config
from app.demo import seed_demo
from app.models import CollectionJob, ContentItem, Source
from app.scheduler.scheduler import Scheduler, next_run
from app.services.analysis import AnalysisWorker
from app.services.collection import CollectionManager, store_items
from app.services.settings import update_settings
from tests.conftest import fake_fetcher, make_item, rss


def build(ollama_client):
    collection = CollectionManager(fake_fetcher(lambda _: rss(("A", "https://example.com/a", "x"))))
    collection.start()
    return Scheduler(collection, AnalysisWorker(ollama_client)), collection


def test_only_due_enabled_sources_are_collected(db, source, ollama_client):
    source.last_run_at = utcnow() - timedelta(minutes=200)
    recent = Source(name="Recent", type="rss", url="https://b.example.com", config={}, last_run_at=utcnow())
    off = Source(name="Off", type="rss", url="https://c.example.com", config={}, enabled=False)
    db.add_all([recent, off])
    db.commit()
    scheduler, collection = build(ollama_client)
    assert scheduler.collect_due() == 1
    collection._pool.shutdown(wait=True)
    job = db.scalar(select(CollectionJob))
    assert (job.source_id, job.trigger) == (source.id, "scheduled")
    assert next_run(off) is None and next_run(recent) > utcnow()


def test_pausing_collection(db, source, ollama_client):
    update_settings(db, {"collection_enabled": False})
    scheduler, collection = build(ollama_client)
    assert scheduler.collect_due() == 0
    collection.stop()


def test_analysis_batches_are_limited_and_spaced(db, source, ollama_client):
    store_items(db, source, [make_item(f"Item {n}", content=f"Text number {n}. " * 20) for n in range(8)])
    db.commit()
    update_settings(db, {"ai_batch_size": 3})
    scheduler, collection = build(ollama_client)
    assert scheduler.analyse_batch() == 3
    assert scheduler.analyse_batch() == 0  # too soon
    collection.stop()


def test_starts_and_stops_cleanly(db, ollama_client):
    scheduler, collection = build(ollama_client)
    scheduler.start()
    assert scheduler.running
    scheduler.stop()
    collection.stop()
    assert not scheduler.running


def test_demo_data_is_labelled(db):
    seed_demo(db)
    db.commit()
    assert db.scalar(select(func.count(ContentItem.id))) > 100
    for item in db.scalars(select(ContentItem)):
        assert item.url.startswith("https://example.com/demo/")
        assert item.summary is None or "demo" in item.summary.model
    assert all(s.name.startswith("Demo ") for s in db.scalars(select(Source)))


def test_demo_mode_refuses_to_collect_live_items(client, source, monkeypatch):
    monkeypatch.setattr(get_config(), "demo", True)
    response = client.post(f"/api/sources/{source.id}/collect")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "demo_mode"
    assert client.get("/api/collection/jobs").json()["total"] == 0
