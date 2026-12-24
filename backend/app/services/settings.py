"""User-changeable settings, stored in the database and validated on every write."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy.orm import Session

from app.core.config import get_config
from app.models import SystemSetting

MODEL_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._\-/]*(:[A-Za-z0-9._\-]+)?$"


class AppSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ai_enabled: bool = True
    ai_model: str = Field(
        default_factory=lambda: get_config().ai_model, max_length=100, pattern=MODEL_PATTERN
    )
    ai_fallback_model: str = Field(
        default_factory=lambda: get_config().ai_fallback_model, max_length=100, pattern=MODEL_PATTERN
    )
    ai_auto_analyse: bool = True
    ai_batch_size: int = Field(default=5, ge=1, le=50)
    ai_batch_interval_minutes: int = Field(default=10, ge=1, le=1440)
    interests: str = Field(default="AI, developer tools, open-source software", max_length=300)

    collection_enabled: bool = True
    default_interval_minutes: int = Field(default=120, ge=15, le=10080)

    @field_validator("interests")
    @classmethod
    def _one_line(cls, value: str) -> str:
        return " ".join(value.split())


def load_settings(db: Session) -> AppSettings:
    known = AppSettings.model_fields
    values = {row.key: row.value for row in db.query(SystemSetting) if row.key in known}
    try:
        return AppSettings(**values)
    except ValidationError as exc:
        # A value from an older version no longer fits: drop just that one.
        for error in exc.errors():
            values.pop(str(error["loc"][0]), None)
        return AppSettings(**values)


def update_settings(db: Session, changes: dict[str, Any]) -> AppSettings:
    merged = AppSettings(**{**load_settings(db).model_dump(), **changes})
    for key in changes:
        db.merge(SystemSetting(key=key, value=getattr(merged, key)))
    db.commit()
    return merged
