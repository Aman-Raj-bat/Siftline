"""Everything on the Overview page, counted from the database."""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models import (
    CollectionJob, ContentItem, ContentSummary, ContentTopic, SavedItem, Source,
)
from app.schemas.sources import JobOut
from app.schemas.system import Dashboard, DashboardStats, KindCount, PipelineStage, SourceActivity
from app.services import trends
from app.services.content import ContentFilter, list_items, load_items, to_out


def _count(db: Session, query) -> int:
    return db.scalar(query) or 0


def build(db: Session, days: int) -> Dashboard:
    now = utcnow()
    since, before = now - timedelta(days=days), now - timedelta(days=days * 2)
    collected = ContentItem.collected_at
    items = select(func.count(ContentItem.id))

    stats = DashboardStats(
        total_items=_count(db, items),
        new_items=_count(db, items.where(collected >= since)),
        previous_new_items=_count(db, items.where(collected >= before, collected < since)),
        active_sources=_count(db, select(func.count(Source.id)).where(Source.enabled)),
        total_sources=_count(db, select(func.count(Source.id))),
        topics_found=_count(db, select(func.count(func.distinct(ContentTopic.topic_id)))),
        analysed_items=_count(db, select(func.count(ContentSummary.id))),
        saved_items=_count(db, select(func.count(SavedItem.id))),
    )

    # The pipeline covers finished runs inside the selected period. What is new is counted from the
    # library, not from the runs: items deleted since (with their source, say) are no longer in it.
    fetched, updated, duplicates, invalid = db.execute(
        select(*(
            func.coalesce(func.sum(c), 0) for c in (
                CollectionJob.fetched, CollectionJob.updated, CollectionJob.duplicates, CollectionJob.invalid,
            )
        )).where(CollectionJob.status == "succeeded", CollectionJob.finished_at >= since)
    ).one()
    recent_ids = select(ContentItem.id).where(collected >= since)
    tagged = _count(db, select(func.count(func.distinct(ContentTopic.content_id)))
                    .where(ContentTopic.content_id.in_(recent_ids)))
    analysed = _count(db, select(func.count(ContentSummary.id)).where(ContentSummary.content_id.in_(recent_ids)))
    pipeline = [
        PipelineStage(key="fetched", label="Fetched", count=fetched, detail="records read from sources"),
        PipelineStage(
            key="unique", label="Kept as new", count=stats.new_items,
            detail=f"{duplicates + updated:,} already known, {invalid:,} invalid",
        ),
        PipelineStage(key="tagged", label="Matched to topics", count=tagged, detail="of items now in the library"),
        PipelineStage(key="analysed", label="Analysed by AI", count=analysed, detail="with a stored summary"),
    ]

    window = trends.make_window(db, max(days, 7), now)
    rising = trends.topic_trends(db, window, ContentFilter())[:6]

    # The model often gives several items the same score, so the newest of them come first.
    top_ids = list(db.scalars(
        select(ContentItem.id).join(ContentSummary, ContentSummary.content_id == ContentItem.id)
        .where(collected >= since)
        .order_by(ContentSummary.relevance_score.desc(), ContentItem.activity_at.desc(), ContentItem.id.desc())
        .limit(5)
    ))
    top = [to_out(i) for i in load_items(db, top_ids)]
    kinds = [
        KindCount(kind=kind, collected=count, read=read, top=sum(item.content_type == kind for item in top))
        for kind, count, read in db.execute(
            select(ContentItem.content_type, func.count(ContentItem.id), func.count(ContentSummary.id))
            .outerjoin(ContentSummary, ContentSummary.content_id == ContentItem.id)
            .where(collected >= since).group_by(ContentItem.content_type).order_by(ContentItem.content_type)
        )
    ]
    insight_ids = list(db.scalars(
        select(ContentSummary.content_id).order_by(ContentSummary.generated_at.desc()).limit(4)
    ))
    per_source = dict(db.execute(
        select(ContentItem.source_id, func.count(ContentItem.id)).where(collected >= since)
        .group_by(ContentItem.source_id)
    ).tuples().all())
    sources = [
        SourceActivity(
            id=s.id, name=s.name, type=s.type, new_items=per_source.get(s.id, 0),
            last_success_at=s.last_success_at, last_error=s.last_error,
        )
        for s in db.scalars(select(Source).where(Source.enabled))
    ]
    end = window.end
    return Dashboard(
        days=days, stats=stats, top=top, kinds=kinds, pipeline=pipeline, trending=rising,
        trending_note=window.note,
        latest=list_items(db, ContentFilter(), "newest", 1, 13)[0],
        activity=trends.daily_counts(db, end - timedelta(days=max(days, 7)), end, ContentFilter(), collected),
        insights=[to_out(i) for i in load_items(db, insight_ids)],
        source_activity=sorted(sources, key=lambda s: (-s.new_items, s.name)),
        recent_jobs=[
            JobOut.model_validate(j)
            for j in db.scalars(select(CollectionJob).order_by(CollectionJob.id.desc()).limit(6))
        ],
    )
