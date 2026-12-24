"""arXiv papers, via the public export API."""

import re
from typing import Any

import feedparser
from pydantic import BaseModel, Field, field_validator

from app.connectors.base import Connector, NormalisedItem
from app.connectors.rss import struct_to_datetime
from app.core.net import Fetcher, FetchError
from app.core.text import clean_text

API = "https://export.arxiv.org/api/query"
CATEGORY = re.compile(r"^[a-z][a-z\-]+(\.[A-Za-z][A-Za-z\-]+)?$")


class ArxivConfig(BaseModel):
    categories: list[str] = Field(default=["cs.AI", "cs.CL"], min_length=1, max_length=10)
    limit: int = Field(default=50, ge=1, le=100)

    @field_validator("categories")
    @classmethod
    def _categories(cls, value: list[str]) -> list[str]:
        cleaned = list(dict.fromkeys(c.strip() for c in value if c.strip()))
        if not cleaned:
            raise ValueError("Choose at least one arXiv category")
        for category in cleaned:
            if not CATEGORY.match(category):
                raise ValueError(f"“{category}” is not an arXiv category (for example: cs.AI)")
        return cleaned


class ArxivConnector(Connector):
    type = "arxiv"
    label = "arXiv"
    config_model = ArxivConfig
    min_interval_minutes = 60

    def describe_url(self, config: BaseModel, url: str) -> str:
        return f"https://arxiv.org/list/{config.categories[0]}/recent"  # type: ignore[attr-defined]

    def fetch(self, fetcher: Fetcher, url: str, config: ArxivConfig) -> list[Any]:
        response = fetcher.get(
            API,
            params={
                "search_query": " OR ".join(f"cat:{c}" for c in config.categories),
                "sortBy": "submittedDate",
                "sortOrder": "descending",
                "start": 0,
                "max_results": config.limit,
            },
            min_interval=3,  # arXiv asks for three seconds between requests
        )
        feed = feedparser.parse(response.content)
        if not feed.get("version"):
            raise FetchError("arXiv returned a response Siftline could not read.")
        if len(feed.entries) == 1 and "api/errors" in feed.entries[0].get("id", ""):
            raise FetchError(f"arXiv rejected the query: {clean_text(feed.entries[0].summary, 200)}")
        if not feed.entries:
            raise FetchError("arXiv returned no papers. Check the categories, or try again later.")
        return feed.entries

    def normalise(self, raw: Any) -> NormalisedItem:
        authors = [a.get("name", "") for a in raw.get("authors", [])]
        categories = [t.get("term", "") for t in raw.get("tags", [])]
        return NormalisedItem(
            title=raw.get("title", ""),
            url=raw["id"].replace("http://", "https://"),
            content=clean_text(raw.get("summary")),
            author=", ".join(authors[:8]) + (f" and {len(authors) - 8} more" if len(authors) > 8 else ""),
            published_at=struct_to_datetime(raw.get("published_parsed")),
            content_type="paper",
            extra={
                "authors": authors[:50],
                "categories": categories,
                "pdf_url": next(
                    (x["href"] for x in raw.get("links", []) if x.get("type") == "application/pdf"), None
                ),
                "comment": clean_text(raw.get("arxiv_comment"), 300) or None,
            },
        )
