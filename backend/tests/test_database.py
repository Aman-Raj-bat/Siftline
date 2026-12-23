import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.database import fts
from app.models import Base, ContentItem, ContentSummary, SavedItem, SystemSetting, UserNote
from app.services.collection import store_items
from app.services.settings import load_settings, update_settings
from tests.conftest import make_item


def test_migrations_match_the_models(engine):
    with engine.connect() as connection:
        context = MigrationContext.configure(connection)
        differences = [d for d in compare_metadata(context, Base.metadata) if "content_fts" not in str(d)]
    assert differences == []


def test_canonical_url_is_unique(db, source):
    store_items(db, source, [make_item("One")])
    db.commit()
    original = db.scalar(select(ContentItem))
    copy = ContentItem(**{
        c.name: getattr(original, c.name) for c in ContentItem.__table__.columns if c.name != "id"
    })
    db.add(copy)
    with pytest.raises(IntegrityError):
        db.commit()


def test_deleting_a_source_keeps_its_items(db, source):
    store_items(db, source, [make_item("Kept")])
    db.commit()
    db.delete(source)
    db.commit()
    db.expire_all()
    item = db.scalar(select(ContentItem))
    assert item.source_id is None and item.source_name == "Test Feed"


def test_deleting_an_item_removes_everything_attached(db, source):
    store_items(db, source, [make_item("Gone soon", content="Rust compiler " * 20)])
    item = db.scalar(select(ContentItem))
    item.saved = SavedItem()
    item.note = UserNote(body="note")
    item.summary = ContentSummary(short_summary="s", detailed_summary="d", relevance_score=1, model="m")
    db.commit()
    db.execute(text("DELETE FROM content_items"))
    db.commit()
    for table in ("saved_items", "user_notes", "content_summaries", "content_topics", "content_fts"):
        assert db.scalar(text(f"SELECT count(*) FROM {table}")) == 0, table


def test_index_is_rebuilt_when_it_falls_behind(engine, db, source):
    store_items(db, source, [make_item("Findable")])
    db.commit()
    db.execute(text("DELETE FROM content_fts"))
    db.commit()
    fts.ensure_index(engine)
    assert db.scalar(text("SELECT count(*) FROM content_fts")) == 1


def test_settings_survive_an_invalid_stored_value(db):
    update_settings(db, {"interests": "databases"})
    db.merge(SystemSetting(key="ai_batch_size", value=-4))
    db.commit()
    settings = load_settings(db)
    assert settings.interests == "databases" and settings.ai_batch_size == 5
