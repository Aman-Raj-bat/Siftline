"""RSS and Atom feeds."""

import calendar
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urljoin

import feedparser
from bs4 import BeautifulSoup
from pydantic import BaseModel, Field

from app.connectors.base import Connector, NormalisedItem
from app.core.net import Fetcher, FetchError
from app.core.text import clean_text, html_to_text, plain_text

ACCEPT = "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5"


class RSSConfig(BaseModel):
    limit: int = Field(default=50, ge=1, le=200)


class FeedInfo(BaseModel):
    url: str
    title: str
    entries: int


def struct_to_datetime(value: Any) -> datetime | None:
    try:
        return datetime.fromtimestamp(calendar.timegm(value), UTC) if value else None
    except (ValueError, OverflowError, OSError, TypeError):
        return None


def _parse(body: bytes, content_type: str) -> Any:
    return feedparser.parse(body, response_headers={"content-type": content_type})


class RSSConnector(Connector):
    type = "rss"
    label = "RSS / Atom"
    config_model = RSSConfig

    def describe_url(self, config: BaseModel, url: str) -> str:
        return url

    def fetch(self, fetcher: Fetcher, url: str, config: RSSConfig) -> list[Any]:
        response = fetcher.get(url, headers={"Accept": ACCEPT}, min_interval=1)
        feed = _parse(response.content, response.headers.get("content-type", ""))
        if not feed.entries and not feed.get("version"):
            raise FetchError("That address did not return a valid RSS or Atom feed.")
        base = str(response.url)
        for entry in feed.entries:
            entry["_base"] = base
        return feed.entries[: config.limit]

    def normalise(self, raw: Any) -> NormalisedItem:
        link = raw.get("link") or (raw.get("id") if str(raw.get("id", "")).startswith("http") else "")
        bodies = [c.get("value", "") for c in raw.get("content", [])] + [raw.get("summary", "")]
        content = max((html_to_text(b, structure=True) for b in bodies), key=len)
        return NormalisedItem(
            title=html_to_text(raw.get("title")) or clean_text(plain_text(content), 100),
            url=urljoin(raw["_base"], link) if link else "",
            content=content,
            author=raw.get("author"),
            published_at=struct_to_datetime(raw.get("published_parsed") or raw.get("updated_parsed")),
            content_type="article",
            tags=[t.get("term") or "" for t in raw.get("tags", [])][:10],
        )

    def check(self, fetcher: Fetcher, url: str) -> FeedInfo:
        """Confirm a URL is a feed, following a page's advertised feed link if it is not."""
        for attempt in range(2):
            response = fetcher.get(url, headers={"Accept": ACCEPT})
            feed = _parse(response.content, response.headers.get("content-type", ""))
            if feed.entries or feed.get("version"):
                title = clean_text(html_to_text(feed.feed.get("title")), 120)
                return FeedInfo(url=url, title=title, entries=len(feed.entries))
            link = BeautifulSoup(response.content[:500_000], "html.parser").find(
                "link", type=["application/rss+xml", "application/atom+xml"], href=True
            )
            if attempt or link is None:
                break
            url = urljoin(str(response.url), str(link["href"]))
        raise FetchError("No RSS or Atom feed was found at that address.")
