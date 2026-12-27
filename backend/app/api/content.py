import time
from typing import Annotated, Literal

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse
from sqlalchemy import func, select

from app.api.deps import DB, Filters, PageNumber, PageSize
from app.core.time import utcnow
from app.database.fts import fts_available
from app.models import ContentItem, ContentTopic, SavedItem, Topic, UserNote
from app.schemas.common import Message, Page
from app.schemas.content import ItemDetail, ItemOut, NoteIn, SearchResults
from app.services import content as service
from app.services.search import search

router = APIRouter()


@router.get("/content", response_model=Page[ItemOut], tags=["content"])
def list_content(
    db: DB, filters: Filters, sort: Literal["newest", "relevance", "collected"] = "newest",
    page: PageNumber = 1, page_size: PageSize = 20,
):
    items, total = service.list_items(db, filters, sort, page, page_size)
    return Page[ItemOut](items=items, total=total, page=page, page_size=page_size)


@router.get("/content/{item_id}", response_model=ItemDetail, tags=["content"])
def get_content(item_id: int, db: DB):
    return service.to_detail(db, service.get_item(db, item_id))


@router.put("/content/{item_id}/read", response_model=ItemOut, tags=["content"])
def mark_read(item_id: int, db: DB):
    """Remember that the item was opened. Keeps the first time if called again."""
    item = service.get_item(db, item_id)
    if item.read_at is None:
        item.read_at = utcnow()
        db.commit()
    return service.to_out(item)


@router.put("/content/{item_id}/note", response_model=ItemOut, tags=["saved"])
def set_note(item_id: int, body: NoteIn, db: DB):
    """Create or replace the personal note. An empty body removes it."""
    item = service.get_item(db, item_id)
    text = body.body.strip()
    if not text:
        item.note = None
    elif item.note:
        item.note.body, item.note.updated_at = text, utcnow()
    else:
        item.note = UserNote(content_id=item.id, body=text)
    db.commit()
    return service.to_out(item)


@router.get("/search", response_model=SearchResults, tags=["search"])
def search_content(
    db: DB, filters: Filters, q: Annotated[str, Query(max_length=300)] = "",
    sort: Literal["relevance", "newest"] = "relevance", page: PageNumber = 1, page_size: PageSize = 20,
):
    """Search titles, text, keywords and AI summaries. Supports "exact phrases" and -excluded words."""
    started = time.perf_counter()
    items, total = search(db, q, filters, sort, page, page_size)
    return SearchResults(
        items=items, total=total, page=page, page_size=page_size,
        engine="fts5" if fts_available() else "basic",
        took_ms=round((time.perf_counter() - started) * 1000),
    )


@router.get("/topics", tags=["topics"])
def list_topics(db: DB) -> list[dict]:
    """Every topic with the number of items carrying it."""
    rows = db.execute(
        select(Topic.slug, Topic.name, Topic.description, func.count(ContentTopic.content_id).label("count"))
        .outerjoin(ContentTopic).group_by(Topic.id).order_by(func.count(ContentTopic.content_id).desc(), Topic.name)
    )
    return [dict(r._mapping) for r in rows]


@router.get("/saved", response_model=Page[ItemOut], tags=["saved"])
def list_saved(
    db: DB, filters: Filters, q: Annotated[str, Query(max_length=300)] = "",
    page: PageNumber = 1, page_size: PageSize = 20,
):
    """Saved items, most recently saved first. q searches the items and your notes."""
    filters.saved = True
    if not q.strip():
        items, total = service.list_items(db, filters, "saved", page, page_size)
        return Page[ItemOut](items=items, total=total, page=page, page_size=page_size)
    hits, _ = search(db, q, filters, "relevance", 1, 500)
    pattern = "%" + q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    noted = db.scalars(filters.apply(
        select(ContentItem.id).join(UserNote).where(UserNote.body.ilike(pattern, escape="\\"))
    ))
    ids = list(dict.fromkeys([h.id for h in hits] + list(noted)))
    chosen = service.load_items(db, ids[(page - 1) * page_size : page * page_size])
    return Page[ItemOut](items=[service.to_out(i) for i in chosen], total=len(ids), page=page, page_size=page_size)


@router.get("/saved/export", tags=["saved"])
def export_saved(db: DB):
    """All saved items with notes, as a JSON download."""
    rows = db.scalars(
        select(ContentItem).options(*service.LOAD).join(SavedItem).order_by(SavedItem.created_at.desc())
    ).unique()
    data = [
        {
            **service.to_out(r).model_dump(mode="json", include={
                "title", "url", "source_name", "content_type", "author", "published_at", "saved_at", "short_summary",
            }),
            "topics": [t.topic.name for t in r.topic_links], "note": r.note.body if r.note else None,
        }
        for r in rows
    ]
    name = f"siftline-saved-{utcnow():%Y-%m-%d}.json"
    return JSONResponse(data, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.put("/saved/{item_id}", response_model=ItemOut, tags=["saved"])
def save_item(item_id: int, db: DB):
    item = service.get_item(db, item_id)
    if item.saved is None:
        item.saved = SavedItem(content_id=item.id)
        db.commit()
    return service.to_out(item)


@router.delete("/saved/{item_id}", response_model=Message, tags=["saved"])
def unsave_item(item_id: int, db: DB):
    """Remove from saved. Any note on the item is kept."""
    service.get_item(db, item_id).saved = None
    db.commit()
    return Message(message="Removed from saved items.")
