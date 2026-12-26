from pydantic import BaseModel

from app.core.time import UTCDateTime


class Window(BaseModel):
    days: int
    start: UTCDateTime
    end: UTCDateTime
    previous_start: UTCDateTime
    oldest_collected_at: UTCDateTime | None
    comparison_reliable: bool
    note: str | None


class TopicTrend(BaseModel):
    slug: str
    name: str
    count: int
    previous: int
    change: int
    change_percent: float | None


class KeywordTrend(BaseModel):
    keyword: str
    count: int
    previous: int


class SourceTrend(BaseModel):
    source_id: int | None
    name: str
    type: str
    count: int
    previous: int


class DayCount(BaseModel):
    date: str
    count: int


class TopicSeries(BaseModel):
    slug: str
    name: str
    points: list[int]


class Timeline(BaseModel):
    dates: list[str]
    series: list[TopicSeries]


class TrendReport(BaseModel):
    window: Window
    total: int
    previous_total: int
    topics: list[TopicTrend]
    timeline: Timeline
    keywords: list[KeywordTrend]
    sources: list[SourceTrend]
    published: list[DayCount]
    published_previous: list[DayCount]
    collected: list[DayCount]


class Interpretation(BaseModel):
    text: str
    caveat: str
    model: str
    generated_at: UTCDateTime
