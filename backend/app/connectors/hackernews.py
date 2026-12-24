"""Hacker News, via the official Firebase API."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.connectors.base import Connector, NormalisedItem
from app.core.net import Fetcher, FetchError
from app.core.text import html_to_text

API = "https://hacker-news.firebaseio.com/v0"
SITE = "https://news.ycombinator.com"
PAGE_SIZE = 20


class HackerNewsConfig(BaseModel):
    list: Literal["top", "new", "best"] = "top"
    limit: int = Field(default=60, ge=1, le=200)


class HackerNewsConnector(Connector):
    type = "hackernews"
    label = "Hacker News"
    config_model = HackerNewsConfig

    def describe_url(self, config: BaseModel, url: str) -> str:
        paths = {"top": "/news", "new": "/newest", "best": "/best"}
        return SITE + paths[config.list]  # type: ignore[attr-defined]

    def fetch(self, fetcher: Fetcher, url: str, config: HackerNewsConfig) -> list[dict]:
        ids = fetcher.get(f"{API}/{config.list}stories.json").json()
        if not isinstance(ids, list):
            raise FetchError("Hacker News returned a response Siftline could not read.")
        ids = [i for i in ids if isinstance(i, int)][: config.limit]

        def load(item_id: int) -> dict | None:
            return fetcher.get(f"{API}/item/{item_id}.json").json()

        stories: list[dict] = []
        # The API returns one story per request: page through with a few connections at a time.
        with ThreadPoolExecutor(max_workers=4, thread_name_prefix="hn") as pool:
            for start in range(0, len(ids), PAGE_SIZE):
                stories.extend(s for s in pool.map(load, ids[start : start + PAGE_SIZE]) if s)
        return [
            s for s in stories
            if s.get("type") in ("story", "job") and not s.get("dead") and not s.get("deleted")
        ]

    def normalise(self, raw: dict) -> NormalisedItem:
        discussion = f"{SITE}/item?id={raw['id']}"
        return NormalisedItem(
            title=raw.get("title", ""),
            url=raw.get("url") or discussion,
            content=html_to_text(raw.get("text"), structure=True),
            author=raw.get("by"),
            published_at=datetime.fromtimestamp(raw["time"], UTC),
            content_type="story",
            extra={
                "score": raw.get("score", 0),
                "comments": raw.get("descendants", 0),
                "discussion_url": discussion,
            },
        )
