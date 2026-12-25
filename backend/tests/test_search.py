import pytest

from app.database.fts import set_fts_available
from app.services.collection import store_items
from app.services.content import ContentFilter
from app.services.search import parse_query, search
from tests.conftest import make_item


@pytest.fixture(params=["fts5", "basic"])
def library(request, db, source):
    """Runs every test against the FTS5 engine and the fallback."""
    store_items(db, source, [
        make_item("Postgres vacuum explained", content="How autovacuum keeps tables small.", published_at="2026-12-01T00:00:00Z"),
        make_item("Notes on storage", content="A long look at postgres and sqlite page layouts.", published_at="2026-12-10T00:00:00Z"),
        make_item("Rust for beginners", content="Ownership and borrowing.", published_at="2026-12-05T00:00:00Z"),
        make_item("100% uptime", content="A discussion of C++ and reliability."),
    ])
    db.commit()
    set_fts_available(request.param == "fts5")
    return db


def titles(db, query, sort="relevance", **filters):
    return [h.title for h in search(db, query, ContentFilter(**filters), sort, 1, 20)[0]]


def test_title_matches_rank_first(library):
    assert titles(library, "postgres") == ["Postgres vacuum explained", "Notes on storage"]


def test_newest_first(library):
    assert titles(library, "postgres", "newest")[0] == "Notes on storage"


def test_all_words_must_match_and_exclusion_works(library):
    assert titles(library, "postgres sqlite") == ["Notes on storage"]
    assert titles(library, "postgres -sqlite") == ["Postgres vacuum explained"]


def test_phrases_and_prefixes(library):
    assert titles(library, '"page layouts"') == ["Notes on storage"]
    assert titles(library, '"layouts page"') == []
    assert titles(library, "borrow") == ["Rust for beginners"]


@pytest.mark.parametrize("query", ['"', "AND OR NOT", "a* NEAR(b)", "title:x", "(((", "'; DROP TABLE x --", "%", "-", "^x", "é" * 200])
def test_odd_input_never_fails(library, query):
    search(library, query, ContentFilter(), "relevance", 1, 20)


def test_wildcards_are_literal(library):
    assert titles(library, "100%") == ["100% uptime"]


def test_filters_and_highlighting(library):
    from datetime import date

    assert titles(library, "postgres", date_from=date(2026, 12, 5)) == ["Notes on storage"]
    assert titles(library, "postgres", date_to=date(2026, 12, 1)) == ["Postgres vacuum explained"]
    assert titles(library, "postgres", source_type="github") == []
    hits, total = search(library, "postgres", ContentFilter(), "relevance", 1, 1)
    assert total == 2 and len(hits) == 1
    assert [(p.text, p.match) for p in hits[0].title_parts] == [("Postgres", True), (" vacuum explained", False)]


def test_parse_query():
    parsed = parse_query('fast "exact words" -slow c++')
    assert (parsed.terms, parsed.phrases, parsed.excluded) == (["fast", "c"], ["exact words"], ["slow"])
