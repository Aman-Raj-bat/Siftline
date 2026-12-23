"""The contract every connector follows.

A connector only knows how to talk to its service: fetch() returns raw records and
normalise() turns one into a NormalisedItem. Validation, canonical URLs, hashing,
duplicate detection, storage and job history are shared, so they behave identically
for every source type (see services/collection.py).
"""

import logging
from abc import ABC, abstractmethod
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, ClassVar

from pydantic import BaseModel, ConfigDict, computed_field, field_validator

from app.core.net import Fetcher
from app.core.text import canonical_url, clean_text, content_hash, plain_text
from app.core.time import to_naive_utc, utcnow

log = logging.getLogger("siftline.connectors")


class NormalisedItem(BaseModel):
    """Validated content in the one shape the rest of the app understands."""

    model_config = ConfigDict(str_strip_whitespace=True)

    title: str
    url: str
    content: str = ""
    author: str | None = None
    published_at: datetime | None = None
    content_type: str
    tags: list[str] = []
    extra: dict[str, Any] = {}

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        value = clean_text(value, 500)
        if not value:
            raise ValueError("missing title")
        return value

    @field_validator("url")
    @classmethod
    def _url(cls, value: str) -> str:
        canonical_url(value)  # raises for anything that is not a normal web address
        if len(value) > 2000:
            raise ValueError("URL too long")
        return value

    @field_validator("author")
    @classmethod
    def _author(cls, value: str | None) -> str | None:
        return clean_text(value, 500) or None

    @field_validator("published_at")
    @classmethod
    def _date(cls, value: datetime | None) -> datetime | None:
        value = to_naive_utc(value)
        # Some feeds publish epoch zero or far-future dates; an unknown date is more honest.
        if value and (value.year < 1990 or value > utcnow() + timedelta(days=1)):
            return None
        return value

    @computed_field
    @property
    def canonical_url(self) -> str:
        return canonical_url(self.url)

    @computed_field
    @property
    def content_hash(self) -> str:
        return content_hash(self.title, plain_text(self.content), self.canonical_url)


@dataclass
class CollectResult:
    items: list[NormalisedItem] = field(default_factory=list)
    fetched: int = 0
    invalid: int = 0


class Connector(ABC):
    type: ClassVar[str]
    label: ClassVar[str]
    config_model: ClassVar[type[BaseModel]]
    min_interval_minutes: ClassVar[int] = 15

    @abstractmethod
    def describe_url(self, config: BaseModel, url: str) -> str:
        """The address shown for this source."""

    @abstractmethod
    def fetch(self, fetcher: Fetcher, url: str, config: BaseModel) -> Iterable[Any]:
        """Download and parse raw records. Raises FetchError with a readable message."""

    @abstractmethod
    def normalise(self, raw: Any) -> NormalisedItem:
        """Convert one record. Raises ValueError if it is unusable."""

    def collect(self, fetcher: Fetcher, url: str, config: dict) -> CollectResult:
        result = CollectResult()
        for raw in self.fetch(fetcher, url, self.config_model.model_validate(config)):
            result.fetched += 1
            try:
                result.items.append(self.normalise(raw))
            except (ValueError, KeyError, TypeError, AttributeError) as exc:
                result.invalid += 1
                log.warning("%s: skipped an invalid record: %s", self.type, str(exc)[:200])
        return result
