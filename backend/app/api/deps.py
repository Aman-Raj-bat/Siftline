"""Shared dependencies."""

from datetime import date
from typing import Annotated, Literal

from fastapi import Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.database.session import get_db
from app.scheduler.scheduler import Scheduler
from app.services.analysis import AnalysisWorker
from app.services.collection import CollectionManager
from app.services.content import ContentFilter
from app.services.ollama import OllamaClient

DB = Annotated[Session, Depends(get_db)]
PageNumber = Annotated[int, Query(ge=1, le=10_000)]
PageSize = Annotated[int, Query(ge=1, le=100)]



def get_collection(request: Request) -> CollectionManager:
    return request.app.state.collection


def get_analysis(request: Request) -> AnalysisWorker:
    return request.app.state.analysis


def get_ollama(request: Request) -> OllamaClient:
    return request.app.state.ollama


def get_scheduler(request: Request) -> Scheduler:
    return request.app.state.scheduler


Collection = Annotated[CollectionManager, Depends(get_collection)]
Analysis = Annotated[AnalysisWorker, Depends(get_analysis)]
Ollama = Annotated[OllamaClient, Depends(get_ollama)]
Schedule = Annotated[Scheduler, Depends(get_scheduler)]


def content_filter(
    source_id: int | None = None,
    source_type: Literal["rss", "github", "hackernews", "arxiv"] | None = None,
    topic: Annotated[str | None, Query(max_length=60)] = None,
    content_type: Literal["article", "story", "repository", "paper"] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    saved: bool | None = None,
    analysed: bool | None = None,
) -> ContentFilter:
    if date_from and date_to and date_from > date_to:
        raise AppError("The start date is after the end date.", code="invalid_dates", status=422)
    if date_to and date_to.year >= 9999:
        raise AppError("The end date is out of range.", code="invalid_dates", status=422)
    return ContentFilter(source_id, source_type, topic, content_type, date_from, date_to, saved, analysed)


Filters = Annotated[ContentFilter, Depends(content_filter)]
