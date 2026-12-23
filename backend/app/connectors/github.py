"""Recently created repositories that are gaining stars, via GitHub's public search API.

GitHub has no official "trending" endpoint. "Most-starred repositories created in the last
N days" is the closest measure the public API supports, and it needs no token.
"""

from datetime import datetime, timedelta
from urllib.parse import urlencode

from pydantic import BaseModel, Field

from app.connectors.base import Connector, NormalisedItem
from app.core.config import get_config
from app.core.net import Fetcher, FetchError
from app.core.time import utcnow

API = "https://api.github.com/search/repositories"
NAME_PATTERN = r"^[A-Za-z0-9+#.\- ]*$"


class GitHubConfig(BaseModel):
    window_days: int = Field(default=14, ge=1, le=365)
    min_stars: int = Field(default=50, ge=0, le=1_000_000)
    language: str = Field(default="", max_length=40, pattern=NAME_PATTERN)
    topic: str = Field(default="", max_length=50, pattern=r"^[a-z0-9\-]*$")
    limit: int = Field(default=50, ge=1, le=100)


class GitHubConnector(Connector):
    type = "github"
    label = "GitHub"
    config_model = GitHubConfig
    min_interval_minutes = 30

    def _query(self, config: GitHubConfig) -> str:
        since = (utcnow() - timedelta(days=config.window_days)).date()
        query = f"created:>={since} stars:>={config.min_stars}"
        if config.language:
            query += f' language:"{config.language}"'
        if config.topic:
            query += f" topic:{config.topic}"
        return query

    def describe_url(self, config: BaseModel, url: str) -> str:
        query = urlencode({"q": self._query(config), "s": "stars", "type": "repositories"})  # type: ignore[arg-type]
        return f"https://github.com/search?{query}"

    def fetch(self, fetcher: Fetcher, url: str, config: GitHubConfig) -> list[dict]:
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if token := get_config().github_token:
            headers["Authorization"] = f"Bearer {token}"
        response = fetcher.get(
            API,
            params={
                "q": self._query(config), "sort": "stars", "order": "desc", "per_page": config.limit,
            },
            headers=headers,
            min_interval=7,  # anonymous search allows 10 requests a minute
        )
        try:
            return response.json()["items"]
        except (ValueError, KeyError, TypeError) as exc:
            raise FetchError("GitHub returned a response Siftline could not read.") from exc

    def normalise(self, raw: dict) -> NormalisedItem:
        topics = raw.get("topics") or []
        description = raw.get("description") or ""
        facts = [description]
        if raw.get("language"):
            facts.append(f"Primary language: {raw['language']}.")
        if topics:
            facts.append(f"Repository topics: {', '.join(topics)}.")
        return NormalisedItem(
            title=raw["full_name"],
            url=raw["html_url"],
            content="\n\n".join(f for f in facts if f),
            author=(raw.get("owner") or {}).get("login"),
            published_at=datetime.fromisoformat(raw["created_at"]),
            content_type="repository",
            tags=topics,
            extra={
                "description": description,
                "stars": raw.get("stargazers_count", 0),
                "forks": raw.get("forks_count", 0),
                "language": raw.get("language"),
                "topics": topics,
                "updated_at": raw.get("pushed_at") or raw.get("updated_at"),
            },
        )
