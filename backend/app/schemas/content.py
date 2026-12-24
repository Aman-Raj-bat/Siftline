from typing import Any

from pydantic import BaseModel, Field

from app.core.time import UTCDateTime
from app.schemas.common import Out, TextPart


class TopicRef(Out):
    slug: str
    name: str


class EntityOut(Out):
    name: str
    type: str


class SummaryOut(Out):
    short_summary: str
    detailed_summary: str
    key_takeaways: list[str]
    keywords: list[str]
    entities: list[EntityOut]
    relevance_score: int
    model: str
    duration_ms: int
    input_truncated: bool
    generated_at: UTCDateTime


class NoteOut(Out):
    body: str
    updated_at: UTCDateTime


class ItemOut(Out):
    id: int
    title: str
    url: str
    source_id: int | None
    source_name: str
    source_type: str
    content_type: str
    author: str | None
    published_at: UTCDateTime | None
    collected_at: UTCDateTime
    excerpt: str
    keywords: list[str]
    topics: list[TopicRef]
    extra: dict[str, Any]
    saved: bool
    saved_at: UTCDateTime | None
    read: bool
    note: NoteOut | None
    ai_status: str
    short_summary: str | None
    relevance_score: int | None


class ItemDetail(ItemOut):
    content: str
    summary: SummaryOut | None
    ai_error: str | None
    analysable: bool
    related: list[ItemOut]


class SearchHit(ItemOut):
    title_parts: list[TextPart]
    snippet_parts: list[TextPart]


class SearchResults(BaseModel):
    items: list[SearchHit]
    total: int
    page: int
    page_size: int
    engine: str = Field(description="fts5, or basic when FTS5 is unavailable")
    took_ms: int


class NoteIn(BaseModel):
    body: str = Field(max_length=10_000)
