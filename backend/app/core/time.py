"""Datetimes are stored as naive UTC, which SQLite and PostgreSQL treat the same way."""

from datetime import UTC, datetime
from typing import Annotated

from pydantic import PlainSerializer


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def to_naive_utc(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(UTC).replace(tzinfo=None)


def _iso_z(value: datetime) -> str:
    return value.isoformat(timespec="seconds") + "Z"


# API type: emits an explicit "Z" so browsers never read UTC values as local time.
UTCDateTime = Annotated[datetime, PlainSerializer(_iso_z, return_type=str, when_used="json")]
