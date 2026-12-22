"""SQLite FTS5 index over collected content.

The index is created at startup rather than in a migration because it depends on how the
local SQLite was compiled. If FTS5 is missing (or the database is not SQLite) search
falls back to LIKE queries: see services/search.py.
"""

import logging

from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

log = logging.getLogger("siftline.search")
_available = False


def fts_available() -> bool:
    return _available


def set_fts_available(value: bool) -> None:
    """Used by tests to exercise the fallback path."""
    global _available
    _available = value


def ensure_index(engine: Engine) -> bool:
    set_fts_available(False)
    if engine.dialect.name != "sqlite":
        return False
    with engine.begin() as conn:
        try:
            conn.execute(
                text(
                    "CREATE VIRTUAL TABLE IF NOT EXISTS content_fts USING fts5("
                    "title, body, keywords, summary, tokenize='porter unicode61 remove_diacritics 2')"
                )
            )
        except Exception as exc:  # sqlite built without FTS5
            log.warning("FTS5 is unavailable, using basic search instead: %s", exc)
            return False
        conn.execute(
            text(
                "CREATE TRIGGER IF NOT EXISTS content_fts_delete AFTER DELETE ON content_items "
                "BEGIN DELETE FROM content_fts WHERE rowid = old.id; END"
            )
        )
    set_fts_available(True)
    with Session(engine) as session:
        items = session.scalar(text("SELECT count(*) FROM content_items"))
        indexed = session.scalar(text("SELECT count(*) FROM content_fts"))
        if items != indexed:
            log.info("Rebuilding search index (%s items, %s indexed)", items, indexed)
            rebuild(session)
            session.commit()
    return True


_SOURCE_ROWS = """
    SELECT i.id, i.title, COALESCE(i.content, ''),
           COALESCE(i.keywords_text, '') || ' ' || COALESCE(i.author, ''),
           COALESCE(s.short_summary, '') || ' ' || COALESCE(s.detailed_summary, '')
    FROM content_items i LEFT JOIN content_summaries s ON s.content_id = i.id
"""


def rebuild(session: Session) -> None:
    if not _available:
        return
    session.execute(text("DELETE FROM content_fts"))
    session.execute(
        text(f"INSERT INTO content_fts(rowid, title, body, keywords, summary) {_SOURCE_ROWS}")
    )


def index_items(session: Session, ids: list[int]) -> None:
    """Refresh index rows for these items. Runs in the caller's transaction."""
    if not _available or not ids:
        return
    session.flush()
    for item_id in ids:
        session.execute(text("DELETE FROM content_fts WHERE rowid = :id"), {"id": item_id})
        session.execute(
            text(
                "INSERT INTO content_fts(rowid, title, body, keywords, summary) "
                f"{_SOURCE_ROWS} WHERE i.id = :id"
            ),
            {"id": item_id},
        )
