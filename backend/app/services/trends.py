"""Trend measurements. Every number is a count of stored items; nothing is predicted.

Topic and keyword activity is dated by when items were published (or collected, if the
source gave no date). Collection volume is dated by when Siftline collected them.
All days are UTC.
"""

from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models import ContentItem, ContentSummary, ContentTopic, Topic
from app.schemas.trends import (
    DayCount, KeywordTrend, SourceTrend, Timeline, TopicSeries, TopicTrend, TrendReport, Window,
)
from app.services.content import ContentFilter


def make_window(db: Session, days: int, now: datetime | None = None) -> Window:
    """The last N whole days including today, and the N days before that."""
    now = now or utcnow()
    end = datetime(now.year, now.month, now.day) + timedelta(days=1)
    start = end - timedelta(days=days)
    previous = start - timedelta(days=days)
    oldest = db.scalar(select(func.min(ContentItem.collected_at)))
    reliable = oldest is not None and oldest <= previous
    note = None
    if oldest is None:
        note = "Nothing has been collected yet."
    elif not reliable:
        note = (
            f"Siftline started collecting on {oldest.day} {oldest:%B %Y}. Comparisons with an earlier period "
            "appear once a full one has been collected."
        )
    return Window(
        days=days, start=start, end=end, previous_start=previous,
        oldest_collected_at=oldest, comparison_reliable=reliable, note=note,
    )


def _between(query: Select, start: datetime, end: datetime, column=ContentItem.activity_at) -> Select:
    return query.where(column >= start, column < end)


def _change(count: int, previous: int) -> float | None:
    return round((count - previous) / previous * 100, 1) if previous else None


def topic_trends(db: Session, window: Window, filters: ContentFilter) -> list[TopicTrend]:
    def counts(start: datetime, end: datetime) -> dict[int, int]:
        query = (
            select(ContentTopic.topic_id, func.count())
            .join(ContentItem, ContentItem.id == ContentTopic.content_id)
            .group_by(ContentTopic.topic_id)
        )
        return dict(db.execute(filters.apply(_between(query, start, end))).tuples().all())

    current = counts(window.start, window.end)
    previous = counts(window.previous_start, window.start)
    trends = [
        TopicTrend(
            slug=t.slug, name=t.name, count=current.get(t.id, 0), previous=previous.get(t.id, 0),
            change=current.get(t.id, 0) - previous.get(t.id, 0),
            change_percent=_change(current.get(t.id, 0), previous.get(t.id, 0)),
        )
        for t in db.scalars(select(Topic)) if t.id in current or t.id in previous
    ]
    return sorted(trends, key=lambda t: (-t.count, -t.change, t.name))


def daily_counts(
    db: Session, start: datetime, end: datetime, filters: ContentFilter, column=ContentItem.activity_at
) -> list[DayCount]:
    day = func.date(column)
    query = _between(select(day, func.count(ContentItem.id)).group_by(day), start, end, column)
    found = {str(d): n for d, n in db.execute(filters.apply(query))}
    return [
        DayCount(date=key, count=found.get(key, 0))
        for i in range((end - start).days)
        if (key := (start + timedelta(days=i)).strftime("%Y-%m-%d"))
    ]


def topic_timeline(db: Session, window: Window, filters: ContentFilter, topics: list[TopicTrend]) -> Timeline:
    dates = [(window.start + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(window.days)]
    slugs = [t.slug for t in topics]
    day = func.date(ContentItem.activity_at)
    query = (
        select(Topic.slug, day, func.count())
        .join(ContentTopic, ContentTopic.topic_id == Topic.id)
        .join(ContentItem, ContentItem.id == ContentTopic.content_id)
        .where(Topic.slug.in_(slugs)).group_by(Topic.slug, day)
    )
    found = {(s, str(d)): n for s, d, n in db.execute(filters.apply(_between(query, window.start, window.end)))}
    return Timeline(
        dates=dates,
        series=[
            TopicSeries(slug=t.slug, name=t.name, points=[found.get((t.slug, d), 0) for d in dates])
            for t in topics
        ],
    )


# Too broad to say anything as a trend, although fine as keywords on a single item.
GENERIC_KEYWORDS = frozenset(
    "agent agents ai app apps code data developer developers issue language llm llms method methods model models paper "
    "performance post project projects research software support system systems task tasks tool tools update user users "
    "version web work".split()
)


def emerging_keywords(db: Session, window: Window, filters: ContentFilter, limit: int = 20) -> list[KeywordTrend]:
    """Keywords on several recent items that were rarer in the previous period.

    Without a full earlier period to compare with, simply the most frequent ones.
    """
    def counts(start: datetime, end: datetime) -> Counter[str]:
        query = select(ContentItem.keywords, ContentSummary.keywords).outerjoin(
            ContentSummary, ContentSummary.content_id == ContentItem.id
        )
        total: Counter[str] = Counter()
        for own, ai in db.execute(filters.apply(_between(query, start, end))):
            total.update({k.lower() for k in [*(own or []), *(ai or [])]})
        return total

    current = counts(window.start, window.end)
    previous = counts(window.previous_start, window.start) if window.comparison_reliable else Counter()
    rising = [
        KeywordTrend(keyword=k, count=n, previous=previous[k])
        for k, n in current.items() if k not in GENERIC_KEYWORDS and n >= 2 and n > previous[k]
    ]
    rising.sort(key=lambda k: (-(k.count - k.previous) * k.count / (k.previous + 1), k.keyword))
    return rising[:limit]


def source_trends(db: Session, window: Window, filters: ContentFilter) -> list[SourceTrend]:
    key = (ContentItem.source_id, ContentItem.source_name, ContentItem.source_type)

    def counts(start: datetime, end: datetime) -> dict:
        query = select(*key, func.count(ContentItem.id)).group_by(*key)
        return {tuple(r[:3]): r[3] for r in db.execute(filters.apply(_between(query, start, end)))}

    current, previous = counts(window.start, window.end), counts(window.previous_start, window.start)
    rows = [
        SourceTrend(source_id=k[0], name=k[1], type=k[2], count=current.get(k, 0), previous=previous.get(k, 0))
        for k in {**current, **previous}
    ]
    return sorted(rows, key=lambda r: (-r.count, r.name))


def report(db: Session, days: int, filters: ContentFilter, now: datetime | None = None) -> TrendReport:
    window = make_window(db, days, now)
    topics = topic_trends(db, window, filters)
    published = daily_counts(db, window.start, window.end, filters)
    before = daily_counts(db, window.previous_start, window.start, filters)
    return TrendReport(
        window=window, total=sum(d.count for d in published), previous_total=sum(d.count for d in before),
        topics=topics, timeline=topic_timeline(db, window, filters, topics[:5]),
        keywords=emerging_keywords(db, window, filters), sources=source_trends(db, window, filters),
        published=published, published_previous=before,
        collected=daily_counts(db, window.start, window.end, filters, ContentItem.collected_at),
    )


def describe_for_model(data: TrendReport) -> str:
    """The measurements as compact text, for research answers and interpretations."""
    period = f"Period: last {data.window.days} days ({data.window.start:%Y-%m-%d} to today)"
    if not data.window.comparison_reliable:
        lines = [f"{period}. Items published: {data.total}. There is no full earlier period to compare with."]
        if data.topics:
            lines.append("Most frequent topics: " + "; ".join(f"{t.name} {t.count}" for t in data.topics[:8]) + ".")
        if data.keywords:
            lines.append("Frequent keywords: " + ", ".join(k.keyword for k in data.keywords[:10]) + ".")
        return "\n".join([*lines, *([f"Limitation: {data.window.note}"] if data.window.note else [])])
    lines = [
        f"{period}, compared with the "
        f"{data.window.days} days before. Items published: {data.total}, previously {data.previous_total}."
    ]
    rising = sorted((t for t in data.topics if t.change > 0), key=lambda t: -t.change)[:6]
    falling = sorted((t for t in data.topics if t.change < 0), key=lambda t: t.change)[:3]
    if rising:
        lines.append("Topics that rose: " + "; ".join(f"{t.name} {t.previous} to {t.count}" for t in rising) + ".")
    if falling:
        lines.append("Topics that fell: " + "; ".join(f"{t.name} {t.previous} to {t.count}" for t in falling) + ".")
    if data.keywords:
        lines.append("Emerging keywords: " + ", ".join(k.keyword for k in data.keywords[:10]) + ".")
    if data.window.note:
        lines.append(f"Limitation: {data.window.note}")
    return "\n".join(lines)
