from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.core.time import UTCDateTime
from app.schemas.common import Out

SourceType = Literal["rss", "github", "hackernews", "arxiv"]


def _clean_name(value: str) -> str:
    value = " ".join(value.split())
    if not value:
        raise ValueError("Give the source a name")
    return value


class SourceIn(BaseModel):
    name: str = Field(max_length=120)
    type: SourceType
    url: str = Field(default="", max_length=2000)
    config: dict[str, Any] = {}
    enabled: bool = True
    interval_minutes: int | None = Field(default=None, ge=1, le=10080)

    _name = field_validator("name")(_clean_name)


class SourcePatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    url: str | None = Field(default=None, max_length=2000)
    config: dict[str, Any] | None = None
    enabled: bool | None = None
    interval_minutes: int | None = Field(default=None, ge=1, le=10080)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        return None if value is None else _clean_name(value)


class SourceOut(Out):
    id: int
    name: str
    type: str
    url: str
    config: dict[str, Any]
    enabled: bool
    interval_minutes: int
    created_at: UTCDateTime
    last_run_at: UTCDateTime | None
    last_success_at: UTCDateTime | None
    last_error: str | None
    next_run_at: UTCDateTime | None
    item_count: int
    active_job: str | None


class FeedCheckIn(BaseModel):
    url: str = Field(min_length=1, max_length=2000)


class FeedCheckOut(BaseModel):
    url: str
    title: str
    entries: int


class JobOut(Out):
    id: int
    source_id: int | None
    source_name: str
    source_type: str
    trigger: str
    status: str
    created_at: UTCDateTime
    started_at: UTCDateTime | None
    finished_at: UTCDateTime | None
    fetched: int
    created: int
    updated: int
    duplicates: int
    invalid: int
    error: str | None


class CollectOut(BaseModel):
    queued: int
    already_running: int
    job_ids: list[int]
