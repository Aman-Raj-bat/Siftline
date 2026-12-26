import json
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.core.time import utcnow
from app.models import ContentItem, ResearchCitation, ResearchSession
from app.services import research
from app.services.collection import store_items
from app.services.ollama import ModelError
from app.services.settings import update_settings
from tests.conftest import make_item

ANSWER = {
    "facts": [
        {"statement": "Lantern is an agent framework with 1,200 stars [1].", "sources": [1]},
        {"statement": "This has no valid source.", "sources": [99]},
    ],
    "interpretation": "Agent tooling is active in this library.",
    "gaps": "Adoption figures are not covered.",
}


@pytest.fixture
def library(db, source):
    now = utcnow()
    store_items(db, source, [
        make_item("Lantern agent framework", content="Lantern is an open-source framework for AI agents. " * 3,
                  published_at=now, content_type="repository", extra={"stars": 1200}),
        make_item("Agents in practice", content="A survey of AI agents and how teams deploy them. " * 3,
                  published_at=now, content_type="paper"),
        make_item("Sourdough at home", content="Flour, water, salt and patience make good bread. " * 3, published_at=now),
    ])
    session = ResearchSession()
    db.add(session)
    db.commit()
    return session


def ask(client, session, question):
    events = list(research.ask(client, session.id, question))
    return events, events[-1]["message"]


def test_answers_cite_real_rows_and_drop_invented_sources(db, library, ollama, ollama_client):
    ollama.replies = [ANSWER]
    events, answer = ask(ollama_client, library, "What is new in AI agents?")
    assert [e["type"] for e in events][:3] == ["question", "sources", "status"]
    assert any(e["type"] == "partial" for e in events)
    assert answer["kind"] == "answer" and len(answer["sections"]["facts"]) == 1
    fact = answer["sections"]["facts"][0]
    assert fact["text"] == "Lantern is an agent framework with 1,200 stars." and fact["unverified_numbers"] == []
    citation = answer["citations"][0]
    row = db.get(ContentItem, citation["content_id"])
    assert (citation["url"], citation["title"]) == (row.url, row.title)
    assert len(answer["citations"]) == 1


def test_unrelated_question_is_declined_without_calling_the_model(library, ollama, ollama_client):
    _, answer = ask(ollama_client, library, "Who won the 1954 cricket match in Madras?")
    assert answer["kind"] == "insufficient" and answer["citations"] == []
    assert "not the live internet" in answer["content"]
    assert ollama.requests == []


def test_model_that_finds_nothing_is_marked_insufficient(library, ollama, ollama_client):
    ollama.replies = [{"facts": [], "interpretation": "", "gaps": "The sources do not say."}]
    _, answer = ask(ollama_client, library, "Which AI agents support Fortran?")
    assert answer["kind"] == "insufficient" and "do not say" in answer["content"]


def test_offline_ai_still_returns_matching_sources(library, ollama, ollama_client):
    ollama.online = False
    _, answer = ask(ollama_client, library, "What is new in AI agents?")
    assert answer["kind"] == "evidence" and len(answer["citations"]) == 2
    assert "Ollama is not running" in answer["content"]


def test_ai_switched_off(db, library, ollama, ollama_client):
    update_settings(db, {"ai_enabled": False})
    _, answer = ask(ollama_client, library, "What is new in AI agents?")
    assert answer["kind"] == "evidence" and ollama.requests == []


def test_broken_replies_fall_back_then_show_sources(library, ollama, ollama_client):
    ollama.replies = ["nonsense", "nonsense"]
    _, answer = ask(ollama_client, library, "What is new in AI agents?")
    assert answer["kind"] == "evidence" and len(ollama.requests) == 2


def test_history_is_kept_and_used(db, library, ollama, ollama_client):
    ollama.replies = [ANSWER, ANSWER]
    ask(ollama_client, library, "What is new in AI agents?")
    ask(ollama_client, library, "Tell me more")
    assert "Earlier in this conversation" in ollama.requests[1]["messages"][1]["content"]
    db.expire_all()
    session = db.get(ResearchSession, library.id)
    assert [m.role for m in session.messages] == ["user", "assistant"] * 2
    assert session.title == "What is new in AI agents?"


def test_citation_outlives_its_item(db, library, ollama, ollama_client):
    ollama.replies = [ANSWER]
    ask(ollama_client, library, "What is new in AI agents?")
    db.execute(ContentItem.__table__.delete())
    db.commit()
    citation = db.scalar(select(ResearchCitation))
    assert citation.content_id is None and citation.url.startswith("https://example.com/")


def test_type_hints_steer_retrieval(db, library):
    assert research.retrieve(db, "Compare recent papers about AI agents").items[0].content_type == "paper"
    assert research.retrieve(db, "Which open-source AI agent projects are popular?").items[0].content_type == "repository"


def test_trend_questions_get_measurements(db, library):
    evidence = research.retrieve(db, "What topics have increased in activity recently?")
    assert "Most frequent topics: " in evidence.measurements and evidence.items


def test_unverified_numbers_are_flagged(db, library):
    item = db.scalar(select(ContentItem).where(ContentItem.content_type == "repository"))
    assert research.unverified_numbers("It has 1,200 stars", [item]) == []
    assert research.unverified_numbers("It has 400,000 stars", [item]) == ["400000"]


def test_partial_json_is_readable_at_every_length():
    text = json.dumps({**ANSWER, "gaps": 'Quotes " and \\ and \u00e9'})
    for length in range(len(text)):
        research.parse_sections(text[:length], [], partial=True)
    assert json.loads(research.close_json('{"a": [{"b": "c')) == {"a": [{"b": "c"}]}


@pytest.mark.parametrize("text", ["", "no json", "{broken", "[1, 2]"])
def test_bad_answers_raise(text):
    with pytest.raises(ModelError):
        research.parse_sections(text, [])


def test_every_citation_has_a_marker_used_in_the_answer(db, library, ollama, ollama_client):
    ollama.replies = [ANSWER]
    _, answer = ask(ollama_client, library, "What is new in AI agents?")
    used = {n for f in answer["sections"]["facts"] for n in f["sources"]}
    assert {c["marker"] for c in answer["citations"]} == used
    assert db.scalar(select(func.count(ResearchCitation.id))) == len(used)


def test_a_named_period_leaves_out_older_items(db, library, source):
    store_items(db, source, [
        make_item("Old agents report", content="AI agents as they were some weeks ago. " * 4, published_at=utcnow() - timedelta(days=20)),
    ])
    db.commit()

    def titles(question):
        return {item.title for item in research.retrieve(db, question).items}

    assert "Old agents report" in titles("What is new in AI agents?")
    assert "Old agents report" in titles("What is new in AI agents this month?")
    assert titles("What is new in AI agents this week?") == {"Lantern agent framework", "Agents in practice"}
