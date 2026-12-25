"""Unified search. Uses FTS5 with BM25 ranking, or LIKE matching when FTS5 is missing."""

import re
from dataclasses import dataclass, field

from sqlalchemy import case, func, literal_column, or_, select, text
from sqlalchemy.orm import Session

from app.core.text import plain_text, shorten
from app.database.fts import fts_available
from app.models import ContentItem
from app.schemas.common import TextPart
from app.schemas.content import SearchHit
from app.services.content import ContentFilter, load_items, to_out

_OPEN, _CLOSE = "\ue000", "\ue001"  # private-use characters: never present in cleaned text
_WEIGHTS = "8.0, 1.0, 4.0, 2.0"  # title, body, keywords, summary


@dataclass
class ParsedQuery:
    terms: list[str] = field(default_factory=list)
    phrases: list[str] = field(default_factory=list)
    excluded: list[str] = field(default_factory=list)

    @property
    def empty(self) -> bool:
        return not (self.terms or self.phrases)


def parse_query(raw: str) -> ParsedQuery:
    """Understands words, "exact phrases" and -excluded words. Everything else is ignored,
    so no input can produce an FTS syntax error."""
    query = ParsedQuery()
    for phrase in re.findall(r'"([^"]+)"', raw):
        if words := re.findall(r"\w+", phrase):
            query.phrases.append(" ".join(words))
    for token in re.sub(r'"[^"]*"', " ", raw).split():
        words = re.findall(r"\w+", token)
        if token.startswith("-") and len(token) > 1:
            query.excluded.extend(words)
        else:
            query.terms.extend(words)
    query.terms = query.terms[:12]
    return query


def to_match(query: ParsedQuery) -> str:
    parts = [f'"{p}"' for p in query.phrases] + [f'"{t}"' for t in query.terms]
    if query.terms and len(query.terms[-1]) >= 2:
        parts[-1] += "*"  # the last word may still be being typed
    match = " AND ".join(parts)
    for word in query.excluded:
        match += f' NOT "{word}"'
    return match


def fts_ranked(match: str):
    """CTE of (id, rank). Materialised because bm25() only works directly on the FTS table."""
    return (
        select(
            literal_column("content_fts.rowid").label("id"),
            literal_column(f"bm25(content_fts, {_WEIGHTS})").label("rank"),
        )
        .select_from(text("content_fts"))
        .where(text("content_fts MATCH :match").bindparams(match=match))
        .cte("hits").prefix_with("MATERIALIZED")
    )


def _split(marked: str) -> list[TextPart]:
    parts: list[TextPart] = []
    for i, chunk in enumerate(re.split(f"[{_OPEN}{_CLOSE}]", marked)):
        if chunk:
            parts.append(TextPart(text=chunk, match=i % 2 == 1))
    return parts


def _plain_highlight(value: str, words: list[str]) -> list[TextPart]:
    if not words or not value:
        return [TextPart(text=value)] if value else []
    pattern = "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))
    return _split(re.sub(f"(?i)({pattern})", rf"{_OPEN}\1{_CLOSE}", value))


def search(
    db: Session, raw: str, filters: ContentFilter, sort: str, page: int, page_size: int
) -> tuple[list[SearchHit], int]:
    query = parse_query(raw)
    if query.empty:
        return [], 0
    if fts_available():
        return _search_fts(db, query, filters, sort, page, page_size)
    return _search_basic(db, query, filters, sort, page, page_size)


def _search_fts(db, query, filters, sort, page, page_size):
    match = to_match(query)
    hits = fts_ranked(match)
    base = filters.apply(select(ContentItem.id).join(hits, hits.c.id == ContentItem.id))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    newest = (ContentItem.activity_at.desc(), ContentItem.id.desc())
    order = newest if sort == "newest" else (hits.c.rank, *newest)
    ids = list(db.scalars(base.order_by(*order).offset((page - 1) * page_size).limit(page_size)))
    if not ids:
        return [], total
    marks = {
        row.id: row
        for row in db.execute(
            text(
                "SELECT rowid AS id, highlight(content_fts, 0, :o, :c) AS title, "
                "snippet(content_fts, 1, :o, :c, '…', 36) AS body, "
                "snippet(content_fts, 3, :o, :c, '…', 36) AS summary "
                f"FROM content_fts WHERE content_fts MATCH :match AND rowid IN ({','.join(map(str, ids))})"
            ),
            {"o": _OPEN, "c": _CLOSE, "match": match},
        )
    }
    results = []
    for item in load_items(db, ids):
        mark = marks[item.id]
        body, summary = mark.body.strip(), mark.summary.strip()
        # Prefer whichever preview contains a match; otherwise whichever has text.
        snippet = body if _OPEN in body or not summary else summary if _OPEN in summary else body or summary
        results.append(SearchHit(
            **to_out(item).model_dump(), title_parts=_split(mark.title),
            snippet_parts=_split(" ".join(plain_text(snippet).split())),
        ))
    return results, total


def _search_basic(db, query, filters, sort, page, page_size):
    def like(word: str):
        safe = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        return f"%{safe}%"

    columns = (ContentItem.title, ContentItem.content, ContentItem.keywords_text)
    words = query.phrases + query.terms
    base = filters.apply(select(ContentItem.id))
    for word in words:
        base = base.where(or_(*(c.ilike(like(word), escape="\\") for c in columns)))
    for word in query.excluded:
        base = base.where(~or_(*(func.coalesce(c, "").ilike(like(word), escape="\\") for c in columns)))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    score = sum(case((ContentItem.title.ilike(like(w), escape="\\"), 1), else_=0) for w in words)
    newest = (ContentItem.activity_at.desc(), ContentItem.id.desc())
    order = newest if sort == "newest" else (score.desc(), *newest)
    ids = list(db.scalars(base.order_by(*order).offset((page - 1) * page_size).limit(page_size)))
    results = []
    for item in load_items(db, ids):
        body = " ".join(plain_text(item.content).split())
        found = [m.start() for w in words if (m := re.search(re.escape(w), body, re.I))]
        start = max(0, min(found) - 60) if found else 0
        snippet = ("…" if start else "") + shorten(body[start:], 240)
        results.append(SearchHit(
            **to_out(item).model_dump(), title_parts=_plain_highlight(item.title, words),
            snippet_parts=_plain_highlight(snippet, words),
        ))
    return results, total
