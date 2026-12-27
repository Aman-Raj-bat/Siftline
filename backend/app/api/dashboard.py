from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import DB
from app.schemas.system import Dashboard
from app.services import dashboard

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("", response_model=Dashboard)
def get_dashboard(db: DB, days: Annotated[int, Query(ge=1, le=90)] = 7):
    """Overview statistics for the last N days."""
    return dashboard.build(db, days)
