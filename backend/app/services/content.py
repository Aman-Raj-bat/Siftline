"""Shared content queries: filtering, loading and converting to API shapes."""

from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from math import log, sqrt

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.errors import NotFound
from app.core.text import plain_text, shorten
from app.models import ContentItem, ContentSummary, ContentTopic, SavedItem, Topic
from app.schemas.content import ItemDetail, ItemOut, NoteOut, SummaryOut, TopicRef
from app.services.analysis import analysable

LOAD = (
    joinedload(ContentItem.summary),
    joinedload(ContentItem.saved),
    joinedload(ContentItem.note),
    selectinload(ContentItem.topic_links),
)


@dataclass
class ContentFilter:
    source_id: int | None = None
    source_type: str | None = None
    topic: str | None = None
    content_type: str | None = None
    date_from: date | None = None
    date_to: date | None = None
    saved: bool | None = None
    analysed: bool | None = None

    def apply(self, query: Select) -> Select:
        if self.source_id is not None:
            query = query.where(ContentItem.source_id == self.source_id)
        if self.source_type:
            query = query.where(ContentItem.source_type == self.source_type)
        if self.content_type:
            query = query.where(ContentItem.content_type == self.content_type)
        if self.topic:
            query = query.where(
                ContentItem.id.in_(
                    select(ContentTopic.content_id).join(Topic).where(Topic.slug == self.topic)
                )
            )
        if self.date_from:
            query = query.where(ContentItem.activity_at >= datetime.combine(self.date_from, time.min))
        if self.date_to:
            end = datetime.combine(self.date_to, time.min) + timedelta(days=1)
            query = query.where(ContentItem.activity_at < end)
        if self.saved is not None:
            ids = select(SavedItem.content_id)
            query = query.where(ContentItem.id.in_(ids) if self.saved else ContentItem.id.not_in(ids))
        if self.analysed is not None:
            ids = select(ContentSummary.content_id)
            query = query.where(ContentItem.id.in_(ids) if self.analysed else ContentItem.id.not_in(ids))
        return query


def _fields(item: ContentItem) -> dict:
    return {
        "id": item.id, "title": item.title, "url": item.url,
        "source_id": item.source_id, "source_name": item.source_name, "source_type": item.source_type,
        "content_type": item.content_type, "author": item.author,
        "published_at": item.published_at, "collected_at": item.collected_at,
        "excerpt": shorten(" ".join(plain_text(item.content).split()), 280),
        "keywords": (item.summary.keywords if item.summary else item.keywords) or [],
        "topics": [TopicRef(slug=t.topic.slug, name=t.topic.name) for t in item.topic_links],
        "extra": item.extra or {},
        "saved": item.saved is not None,
        "saved_at": item.saved.created_at if item.saved else None,
        "read": item.read_at is not None,
        "note": NoteOut.model_validate(item.note) if item.note else None,
        "ai_status": item.ai_status,
        "short_summary": item.summary.short_summary if item.summary else None,
        "relevance_score": item.summary.relevance_score if item.summary else None,
    }


def to_out(item: ContentItem) -> ItemOut:
    return ItemOut(**_fields(item))


def get_item(db: Session, item_id: int) -> ContentItem:
    item = db.scalar(select(ContentItem).options(*LOAD).where(ContentItem.id == item_id))
    if item is None:
        raise NotFound("That item is not in your library. It may have been deleted.")
    return item


def load_items(db: Session, ids: list[int]) -> list[ContentItem]:
    """Load by id, keeping the given order."""
    rows = {i.id: i for i in db.scalars(select(ContentItem).options(*LOAD).where(ContentItem.id.in_(ids)))}
    return [rows[i] for i in ids if i in rows]


def list_items(
    db: Session, filters: ContentFilter, sort: str, page: int, page_size: int
) -> tuple[list[ItemOut], int]:
    total = db.scalar(filters.apply(select(func.count(ContentItem.id)))) or 0
    query = filters.apply(select(ContentItem).options(*LOAD))
    newest = (ContentItem.activity_at.desc(), ContentItem.id.desc())
    if sort == "relevance":
        query = query.outerjoin(ContentSummary, ContentSummary.content_id == ContentItem.id)
        query = query.order_by(func.coalesce(ContentSummary.relevance_score, -1).desc(), *newest)
    elif sort == "collected":
        query = query.order_by(ContentItem.collected_at.desc(), *newest)
    elif sort == "saved":
        query = query.join(SavedItem, SavedItem.content_id == ContentItem.id)
        query = query.order_by(SavedItem.created_at.desc(), *newest)
    else:
        query = query.order_by(*newest)
    rows = db.scalars(query.offset((page - 1) * page_size).limit(page_size)).unique()
    return [to_out(r) for r in rows], total


RELATED_MIN_SIMILARITY = 0.2
RELATED_MIN_SHARED = 2  # one rare word in common is usually a coincidence
RELATED_POOL = 3000


def related_items(db: Session, item: ContentItem, limit: int = 3) -> list[ContentItem]:
    """Items about the same thing: the cosine of their keywords, where rare words count for more.

    Returns fewer than the limit, or nothing, when no item is similar enough.
    """
    rows = db.execute(
        select(ContentItem.id, ContentItem.keywords, ContentSummary.keywords)
        .outerjoin(ContentSummary, ContentSummary.content_id == ContentItem.id)
        .where(ContentItem.id != item.id)
        .order_by(ContentItem.activity_at.desc()).limit(RELATED_POOL)
    )

    def words(*lists: list[str] | None) -> set[str]:
        return {w for keywords in lists for k in keywords or [] for w in k.lower().split() if len(w) > 2}

    mine = words(item.keywords, item.summary.keywords if item.summary else None)
    pool = {row[0]: words(row[1], row[2]) for row in rows}
    seen = Counter(w for found in (mine, *pool.values()) for w in found)
    weight = {w: log((len(pool) + 2) / n) ** 2 for w, n in seen.items()}

    def size(found: set[str]) -> float:
        return sqrt(sum(weight[w] for w in found)) or 1.0

    scores = {
        i: sum(weight[w] for w in shared) / (size(mine) * size(found))
        for i, found in pool.items() if len(shared := mine & found) >= RELATED_MIN_SHARED
    }
    ranked = sorted((i for i, s in scores.items() if s >= RELATED_MIN_SIMILARITY), key=lambda i: -scores[i])
    return load_items(db, ranked[:limit])


def to_detail(db: Session, item: ContentItem) -> ItemDetail:
    return ItemDetail(
        **_fields(item), content=item.content or "",
        summary=SummaryOut.model_validate(item.summary) if item.summary else None,
        ai_error=item.ai_error, analysable=analysable(item),
        related=[to_out(r) for r in related_items(db, item)],
    )
