from typing import Literal

from pydantic import BaseModel, Field

from app.core.time import UTCDateTime
from app.schemas.content import ItemOut
from app.schemas.sources import JobOut
from app.schemas.trends import DayCount, TopicTrend


class ModelInfo(BaseModel):
    name: str
    size_bytes: int
    parameters: str | None = None


class LoadedModel(BaseModel):
    name: str
    size_bytes: int
    gpu_percent: int


class QueueCounts(BaseModel):
    pending: int
    queued: int
    processing: int
    completed: int
    failed: int
    skipped: int


class AIStatus(BaseModel):
    state: Literal["ready", "model_missing", "offline", "disabled"]
    message: str
    version: str | None
    active_model: str | None
    primary_model: str
    fallback_model: str
    primary_installed: bool
    fallback_installed: bool
    models: list[ModelInfo]
    loaded: list[LoadedModel]
    busy: bool
    queue: QueueCounts


class QueueIn(BaseModel):
    limit: int = Field(default=10, ge=1, le=100)


class QueueOut(BaseModel):
    queued: int


class ModelTest(BaseModel):
    ok: bool
    model: str
    message: str
    duration_ms: int


class SystemStatus(BaseModel):
    version: str
    demo: bool
    database: str
    database_bytes: int
    search_engine: str
    scheduler_running: bool
    collection_enabled: bool
    next_collection_at: UTCDateTime | None
    active_jobs: int
    items: int
    unread: int
    saved: int


class Notification(BaseModel):
    id: str
    level: Literal["info", "success", "error"]
    title: str
    detail: str
    href: str
    created_at: UTCDateTime


class CleanupIn(BaseModel):
    older_than_days: int = Field(ge=0, le=3650, description="0 removes every unsaved item")


class CleanupOut(BaseModel):
    deleted: int


class DashboardStats(BaseModel):
    total_items: int
    new_items: int
    previous_new_items: int
    active_sources: int
    total_sources: int
    topics_found: int
    analysed_items: int
    saved_items: int


class PipelineStage(BaseModel):
    key: str
    label: str
    count: int
    detail: str


class KindCount(BaseModel):
    kind: str
    collected: int
    read: int = Field(description="Of those, how many have a summary by the local AI")
    top: int = Field(description="Of those, how many are in the top list")


class Dashboard(BaseModel):
    days: int
    stats: DashboardStats
    top: list[ItemOut] = Field(description="Highest relevance among the items collected in the period")
    kinds: list[KindCount] = Field(description="Items collected in the period, by kind")
    pipeline: list[PipelineStage]
    trending: list[TopicTrend]
    trending_note: str | None
    latest: list[ItemOut]
    activity: list[DayCount]
    insights: list[ItemOut]
    source_activity: list["SourceActivity"]
    recent_jobs: list[JobOut]


class SourceActivity(BaseModel):
    id: int
    name: str
    type: str
    new_items: int
    last_success_at: UTCDateTime | None
    last_error: str | None
