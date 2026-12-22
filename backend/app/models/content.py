from datetime import datetime

from sqlalchemy import JSON, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time import utcnow
from app.models.base import Base


class ContentItem(Base):
    """One collected article, story, repository or paper."""

    __tablename__ = "content_items"
    __table_args__ = (
        Index("ix_content_items_activity", "activity_at", "id"),
        Index("ix_content_items_ai_queue", "ai_status", "ai_queued_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # Items outlive their source, so its name and type are copied here.
    source_id: Mapped[int | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"), index=True
    )
    source_name: Mapped[str] = mapped_column(String(120))
    source_type: Mapped[str] = mapped_column(String(20), index=True)
    content_type: Mapped[str] = mapped_column(String(20), index=True)  # article|story|repository|paper

    title: Mapped[str] = mapped_column(String(500))
    url: Mapped[str] = mapped_column(String(2000))
    canonical_url: Mapped[str] = mapped_column(String(2000), unique=True)
    content_hash: Mapped[str] = mapped_column(String(64), index=True)
    content: Mapped[str] = mapped_column(Text, default="")
    author: Mapped[str | None] = mapped_column(String(500))
    published_at: Mapped[datetime | None]
    collected_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)
    # published_at, or collected_at when the source gives no date. Used for sorting and trends.
    activity_at: Mapped[datetime]
    extra: Mapped[dict] = mapped_column(JSON, default=dict)  # stars, score, categories, ...
    keywords: Mapped[list[str]] = mapped_column(JSON, default=list)
    keywords_text: Mapped[str] = mapped_column(Text, default="")

    read_at: Mapped[datetime | None]  # when the item was first opened in Siftline

    ai_status: Mapped[str] = mapped_column(String(20), default="pending")
    ai_error: Mapped[str | None] = mapped_column(Text)
    ai_attempts: Mapped[int] = mapped_column(default=0)
    ai_queued_at: Mapped[datetime | None]

    summary: Mapped["ContentSummary | None"] = relationship(
        back_populates="item", cascade="all, delete-orphan", passive_deletes=True
    )
    topic_links: Mapped[list["ContentTopic"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )
    saved: Mapped["SavedItem | None"] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    note: Mapped["UserNote | None"] = relationship(cascade="all, delete-orphan", passive_deletes=True)


class ContentSummary(Base):
    """The latest AI analysis of an item, with the model and time that produced it."""

    __tablename__ = "content_summaries"

    id: Mapped[int] = mapped_column(primary_key=True)
    content_id: Mapped[int] = mapped_column(
        ForeignKey("content_items.id", ondelete="CASCADE"), unique=True
    )
    short_summary: Mapped[str] = mapped_column(Text)
    detailed_summary: Mapped[str] = mapped_column(Text)
    key_takeaways: Mapped[list[str]] = mapped_column(JSON, default=list)
    keywords: Mapped[list[str]] = mapped_column(JSON, default=list)
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    relevance_score: Mapped[int] = mapped_column(index=True)
    model: Mapped[str] = mapped_column(String(100))
    duration_ms: Mapped[int] = mapped_column(default=0)
    input_truncated: Mapped[bool] = mapped_column(default=False)
    generated_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)

    item: Mapped[ContentItem] = relationship(back_populates="summary")


class Topic(Base):
    __tablename__ = "topics"

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    description: Mapped[str] = mapped_column(String(300), default="")


class ContentTopic(Base):
    __tablename__ = "content_topics"

    content_id: Mapped[int] = mapped_column(
        ForeignKey("content_items.id", ondelete="CASCADE"), primary_key=True
    )
    topic_id: Mapped[int] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    origin: Mapped[str] = mapped_column(String(10), default="rules")  # rules | ai

    topic: Mapped[Topic] = relationship(lazy="joined")


class SavedItem(Base):
    __tablename__ = "saved_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    content_id: Mapped[int] = mapped_column(
        ForeignKey("content_items.id", ondelete="CASCADE"), unique=True
    )
    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)


class UserNote(Base):
    """A personal note on an item. Independent of saving, so unsaving never loses writing."""

    __tablename__ = "user_notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    content_id: Mapped[int] = mapped_column(
        ForeignKey("content_items.id", ondelete="CASCADE"), unique=True
    )
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)
