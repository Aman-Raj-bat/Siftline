from typing import Any

from fastapi import APIRouter
from pydantic import ValidationError

from app.api.deps import DB, Analysis
from app.core.errors import AppError
from app.services.settings import AppSettings, load_settings, update_settings

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=AppSettings)
def get_settings(db: DB):
    return load_settings(db)


@router.patch("", response_model=AppSettings)
def patch_settings(changes: dict[str, Any], db: DB, worker: Analysis):
    """Change any subset of settings. Unknown names and out-of-range values are rejected."""
    try:
        updated = update_settings(db, changes)
    except ValidationError as exc:
        error = exc.errors()[0]
        name = str(error["loc"][0]).replace("_", " ") if error["loc"] else "setting"
        message = (
            "use a name such as qwen3:4b" if error["type"] == "string_pattern_mismatch"
            else error["msg"].removeprefix("Value error, ")
        )
        raise AppError(f"{name}: {message}", code="invalid_setting", status=422) from exc
    worker.wake()
    return updated
