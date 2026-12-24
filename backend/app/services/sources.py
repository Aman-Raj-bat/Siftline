"""Creating, validating and seeding sources."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.connectors import CONNECTORS
from app.connectors.rss import RSSConnector
from app.core.errors import AppError, Conflict, NotFound
from app.core.net import Fetcher, FetchError, UnsafeURL, validate_public_url
from app.core.text import canonical_url
from app.models import Source

# A small starting set. Every one can be edited, disabled or deleted.
DEFAULT_SOURCES: list[dict] = [
    {"name": "Hacker News · Top", "type": "hackernews", "config": {"list": "top", "limit": 60}, "interval_minutes": 60},
    {"name": "Hacker News · Best", "type": "hackernews", "config": {"list": "best", "limit": 60}, "interval_minutes": 360},
    {"name": "GitHub · New and rising", "type": "github", "config": {"window_days": 14, "min_stars": 50}, "interval_minutes": 360},
    {"name": "arXiv · AI and language", "type": "arxiv", "config": {"categories": ["cs.AI", "cs.CL"]}, "interval_minutes": 720},
    {"name": "Ars Technica", "type": "rss", "url": "https://feeds.arstechnica.com/arstechnica/index", "interval_minutes": 120},
    {"name": "Simon Willison", "type": "rss", "url": "https://simonwillison.net/atom/everything/", "interval_minutes": 240},
    {"name": "The GitHub Blog", "type": "rss", "url": "https://github.blog/feed/", "interval_minutes": 360},
    {"name": "Hugging Face Blog", "type": "rss", "url": "https://huggingface.co/blog/feed.xml", "interval_minutes": 720},
]


def seed_default_sources(db: Session) -> None:
    for spec in DEFAULT_SOURCES:
        config = CONNECTORS[spec["type"]].config_model(**spec.get("config", {})).model_dump()
        db.add(Source(
            name=spec["name"], type=spec["type"], url=spec.get("url", ""), config=config,
            interval_minutes=spec["interval_minutes"],
        ))
    db.commit()


def get_source(db: Session, source_id: int) -> Source:
    source = db.get(Source, source_id)
    if source is None:
        raise NotFound("That source no longer exists.")
    return source


def source_url(source: Source) -> str:
    connector = CONNECTORS[source.type]
    return connector.describe_url(connector.config_model.model_validate(source.config), source.url)


def check_interval(type_: str, minutes: int) -> None:
    connector = CONNECTORS[type_]
    if minutes < connector.min_interval_minutes:
        raise AppError(
            f"{connector.label} can be collected at most every {connector.min_interval_minutes} "
            "minutes, to respect its limits.",
            code="interval_too_short", status=422,
        )


def check_unique(db: Session, name: str, type_: str, url: str, config: dict, ignore: int | None = None) -> None:
    others = select(Source).where(Source.id != (ignore or 0))
    if db.scalar(others.where(func.lower(Source.name) == name.lower())):
        raise Conflict(f"A source named “{name}” already exists.")
    for other in db.scalars(others.where(Source.type == type_)):
        same = canonical_url(other.url) == canonical_url(url) if type_ == "rss" else other.config == config
        if same:
            raise Conflict(f"“{other.name}” already collects exactly this.")


def check_feed(url: str, fetcher: Fetcher | None = None):
    """Validate a feed address by actually reading it."""
    try:
        validate_public_url(url)
        with fetcher or Fetcher(retries=0) as client:
            info = RSSConnector().check(client, url.strip())
        return info
    except (UnsafeURL, FetchError) as exc:
        raise AppError(str(exc), code="invalid_feed", status=422) from exc
