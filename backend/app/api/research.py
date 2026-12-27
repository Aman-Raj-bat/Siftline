import json
import logging
from collections.abc import Iterator

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import DB, Analysis, Ollama
from app.core.errors import NotFound
from app.models import ResearchMessage, ResearchSession
from app.schemas.common import Message
from app.schemas.research import QuestionIn, SessionDetail, SessionOut, SessionRename
from app.services import research

router = APIRouter(prefix="/research", tags=["research"])
log = logging.getLogger("siftline.research")


def _get(db, session_id: int) -> ResearchSession:
    session = db.scalar(
        select(ResearchSession).where(ResearchSession.id == session_id)
        .options(selectinload(ResearchSession.messages).selectinload(ResearchMessage.citations))
    )
    if session is None:
        raise NotFound("That conversation no longer exists.")
    return session


@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(db: DB):
    return list(db.scalars(select(ResearchSession).order_by(ResearchSession.updated_at.desc()).limit(200)))


@router.post("/sessions", response_model=SessionDetail, status_code=201)
def create_session(db: DB):
    session = ResearchSession()
    db.add(session)
    db.commit()
    return _get(db, session.id)


@router.get("/sessions/{session_id}", response_model=SessionDetail)
def get_session(session_id: int, db: DB):
    return _get(db, session_id)


@router.patch("/sessions/{session_id}", response_model=SessionOut)
def rename_session(session_id: int, body: SessionRename, db: DB):
    session = _get(db, session_id)
    session.title = " ".join(body.title.split()) or session.title
    db.commit()
    return session


@router.delete("/sessions/{session_id}", response_model=Message)
def delete_session(session_id: int, db: DB):
    db.delete(_get(db, session_id))
    db.commit()
    return Message(message="Conversation deleted.")


@router.post("/sessions/{session_id}/messages")
def ask(session_id: int, body: QuestionIn, db: DB, client: Ollama, worker: Analysis):
    """Ask a question. Streams one JSON object per line: question, sources, status, partial, then answer.

    Answers use only stored items; nothing is searched on the live internet.
    """
    _get(db, session_id)
    db.rollback()

    def lines() -> Iterator[str]:
        try:
            for event in research.ask(client, session_id, body.question, worker.yield_to_research):
                yield json.dumps(event, ensure_ascii=False) + "\n"
        except Exception:  # the response has started, so the error has to travel in the stream
            log.exception("Research question failed")
            yield json.dumps({"type": "error", "message": "Something went wrong while answering. Try again."}) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store"})
