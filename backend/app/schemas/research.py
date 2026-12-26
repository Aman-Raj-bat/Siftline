from pydantic import BaseModel, Field, field_validator

from app.core.time import UTCDateTime
from app.schemas.common import Out


class Fact(BaseModel):
    text: str
    sources: list[int]
    unverified_numbers: list[str] = []


class Sections(BaseModel):
    facts: list[Fact] = []
    interpretation: str = ""
    gaps: str = ""


class CitationOut(Out):
    marker: int
    content_id: int | None
    title: str
    source_name: str
    url: str
    published_at: UTCDateTime | None
    snippet: str


class MessageOut(Out):
    id: int
    role: str
    content: str
    kind: str
    sections: Sections | None
    model: str | None
    evidence_count: int
    duration_ms: int
    created_at: UTCDateTime
    citations: list[CitationOut]


class SessionOut(Out):
    id: int
    title: str
    created_at: UTCDateTime
    updated_at: UTCDateTime


class SessionDetail(SessionOut):
    messages: list[MessageOut]


class QuestionIn(BaseModel):
    question: str = Field(max_length=1000)

    @field_validator("question")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if len(value.strip()) < 3:
            raise ValueError("Type a question first")
        return value.strip()


class SessionRename(BaseModel):
    title: str = Field(min_length=1, max_length=200)
