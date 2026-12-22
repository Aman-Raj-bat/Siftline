from datetime import datetime

from sqlalchemy import JSON, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time import utcnow
from app.models.base import Base


class ResearchSession(Base):
    __tablename__ = "research_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200), default="New conversation")
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)

    messages: Mapped[list["ResearchMessage"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, order_by="ResearchMessage.id"
    )


class ResearchMessage(Base):
    __tablename__ = "research_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("research_sessions.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(20))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    # answer: written by the model | evidence: sources only, AI was off | insufficient: nothing matched
    kind: Mapped[str] = mapped_column(String(20), default="answer")
    # Structured answer: {"facts": [{"text", "sources"}], "interpretation", "gaps"}
    sections: Mapped[dict | None] = mapped_column(JSON)
    model: Mapped[str | None] = mapped_column(String(100))
    evidence_count: Mapped[int] = mapped_column(default=0)
    duration_ms: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    citations: Mapped[list["ResearchCitation"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, order_by="ResearchCitation.marker"
    )


class ResearchCitation(Base):
    """A source used in an answer. Copies the details so old answers survive item deletion."""

    __tablename__ = "research_citations"

    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[int] = mapped_column(
        ForeignKey("research_messages.id", ondelete="CASCADE"), index=True
    )
    content_id: Mapped[int | None] = mapped_column(
        ForeignKey("content_items.id", ondelete="SET NULL"), index=True
    )
    marker: Mapped[int]
    title: Mapped[str] = mapped_column(String(500))
    source_name: Mapped[str] = mapped_column(String(120))
    url: Mapped[str] = mapped_column(String(2000))
    published_at: Mapped[datetime | None]
    snippet: Mapped[str] = mapped_column(Text, default="")
