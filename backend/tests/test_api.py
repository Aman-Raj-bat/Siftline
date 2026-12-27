import json

import httpx
import pytest

from sqlalchemy import select

from app.models import ContentItem, ContentSummary
from app.services.collection import store_items
from app.services.content import related_items
from tests.conftest import make_item, rss
from tests.helpers import run_jobs, wait_for

BODY = "Acme released an open-source agent framework with sandboxing for tools. " * 4
FEED = "https://news.example.com/feed"


@pytest.fixture
def seeded(client, web):
    web.pages[FEED] = rss(
        ("Acme agent framework", "https://news.example.com/1", BODY), ("Quiet headline", "https://news.example.com/2", ""),
    )
    created = client.post("/api/sources", json={"name": "News", "type": "rss", "url": FEED})
    assert created.status_code == 201, created.text
    assert client.post(f"/api/sources/{created.json()['id']}/collect").status_code == 202
    assert run_jobs(client)[0]["status"] == "succeeded"
    return client


def items(client, **params):
    return client.get("/api/content", params=params).json()["items"]


def test_empty_library_is_all_zeroes(client):
    data = client.get("/api/dashboard").json()
    assert set(data["stats"].values()) == {0} and data["latest"] == [] and len(data["activity"]) == 7
    assert client.get("/api/trends").json()["total"] == 0


def test_dashboard_matches_the_database(seeded):
    data = seeded.get("/api/dashboard").json()
    assert data["stats"]["total_items"] == data["stats"]["new_items"] == 2
    assert [s["count"] for s in data["pipeline"]] == [2, 2, 1, 0]
    assert sum(d["count"] for d in data["activity"]) == 2
    assert data["recent_jobs"][0]["created"] == 2


def test_new_items_exclude_those_deleted_with_their_source(seeded):
    source = seeded.get("/api/sources").json()[0]
    seeded.delete(f"/api/sources/{source['id']}", params={"delete_items": True})
    data = seeded.get("/api/dashboard").json()
    assert data["stats"]["total_items"] == 0
    assert {s["key"]: s["count"] for s in data["pipeline"]} == {"fetched": 2, "unique": 0, "tagged": 0, "analysed": 0}


def test_top_items_are_ranked_by_relevance(seeded, db):
    assert seeded.get("/api/dashboard").json()["top"] == []
    before = seeded.get("/api/dashboard").json()["kinds"]
    assert sum(k["collected"] for k in before) == 2 and sum(k["read"] + k["top"] for k in before) == 0
    for row, score in zip(items(seeded), (40, 90), strict=True):
        db.add(ContentSummary(content_id=row["id"], short_summary="s", detailed_summary="d", relevance_score=score, model="m"))
    db.commit()
    assert [i["relevance_score"] for i in seeded.get("/api/dashboard").json()["top"]] == [90, 40]
    after = seeded.get("/api/dashboard").json()["kinds"]
    assert [sum(k[key] for k in after) for key in ("collected", "read", "top")] == [2, 2, 2]


def test_related_items_must_be_similar_and_are_at_most_three(db, source):
    store_items(db, source, [
        *(make_item(f"Quantum router firmware {word}", url=f"https://example.com/{word}") for word in ("alpha", "beta", "gamma", "delta", "omega")),
        make_item("Sourdough baking temperature"),
        *(make_item(f"Unrelated{n} subject{n} matter{n}") for n in range(30)),  # rare words only stand out in a crowd
    ])
    db.commit()
    rows = {i.title: i for i in db.scalars(select(ContentItem))}
    related = related_items(db, rows["Quantum router firmware alpha"])
    assert len(related) == 3 and all(i.title.startswith("Quantum") for i in related)
    assert related_items(db, rows["Sourdough baking temperature"]) == []


def test_opening_an_item_marks_it_read_once(seeded):
    first = items(seeded)[0]
    unread = lambda: seeded.get("/api/system/status").json()["unread"]  # noqa: E731
    assert first["read"] is False and unread() == 2
    assert seeded.get(f"/api/content/{first['id']}").json()["read"] is False  # reading data changes nothing
    for _ in range(2):
        assert seeded.put(f"/api/content/{first['id']}/read").json()["read"] is True
    assert unread() == 1
    assert seeded.put("/api/content/9999/read").status_code == 404


def test_source_lifecycle(seeded):
    source = seeded.get("/api/sources").json()[0]
    assert source["item_count"] == 2 and source["last_success_at"].endswith("Z")
    url = f"/api/sources/{source['id']}"
    edited = seeded.patch(url, json={"name": "Renamed", "enabled": False, "interval_minutes": 60}).json()
    assert (edited["name"], edited["enabled"], edited["next_run_at"]) == ("Renamed", False, None)
    assert items(seeded)[0]["source_name"] == "Renamed"
    assert seeded.post("/api/collection/run").status_code == 409
    assert seeded.delete(url).status_code == 200
    assert seeded.get("/api/sources").json() == [] and len(items(seeded)) == 2
    assert seeded.delete(url).status_code == 404


def test_deleting_a_source_with_items_spares_saved_ones(seeded):
    keep = items(seeded)[0]["id"]
    seeded.put(f"/api/saved/{keep}")
    source = seeded.get("/api/sources").json()[0]
    seeded.delete(f"/api/sources/{source['id']}", params={"delete_items": True})
    assert [i["id"] for i in items(seeded)] == [keep]


@pytest.mark.parametrize(("body", "message"), [
    ({"name": "x", "type": "rss", "url": ""}, "address"),
    ({"name": " ", "type": "rss", "url": FEED}, "name"),
    ({"name": "x", "type": "rss", "url": "https://nowhere.example.com"}, "404"),
    ({"name": "x", "type": "carrier-pigeon"}, "type"),
    ({"name": "x", "type": "arxiv", "config": {"categories": ["nope!"]}}, "arXiv category"),
    ({"name": "x", "type": "github", "interval_minutes": 5}, "at most every 30"),
])
def test_bad_sources_are_explained(client, body, message):
    reply = client.post("/api/sources", json=body)
    assert reply.status_code == 422 and message in reply.json()["error"]["message"]


def test_duplicate_sources_are_refused(seeded):
    same_url = seeded.post("/api/sources", json={"name": "Other", "type": "rss", "url": FEED})
    same_name = seeded.post("/api/sources", json={"name": "news", "type": "arxiv"})
    assert same_url.status_code == same_name.status_code == 409


def test_failed_collection_is_visible(client, web):
    web.pages[FEED] = rss(("A", "https://news.example.com/1", "x"))
    source = client.post("/api/sources", json={"name": "News", "type": "rss", "url": FEED}).json()
    web.pages[FEED] = httpx.Response(410)
    client.post(f"/api/sources/{source['id']}/collect")
    assert run_jobs(client)[0]["status"] == "failed"
    assert "410" in client.get("/api/sources").json()[0]["last_error"]
    assert client.get("/api/system/notifications").json()[0]["level"] == "error"


def test_save_note_search_export_unsave(seeded):
    item = items(seeded)[0]["id"]
    assert seeded.put(f"/api/saved/{item}").json()["saved"] is True
    seeded.put(f"/api/saved/{item}")  # saving twice is harmless
    seeded.put(f"/api/content/{item}/note", json={"body": " compare with zebra "})
    saved = seeded.get("/api/saved").json()
    assert saved["total"] == 1 and saved["items"][0]["note"]["body"] == "compare with zebra"
    assert seeded.get("/api/saved", params={"q": "zebra"}).json()["total"] == 1
    assert seeded.get("/api/saved", params={"q": "giraffe"}).json()["total"] == 0
    assert seeded.get("/api/saved/export").json()[0]["note"] == "compare with zebra"
    seeded.delete(f"/api/saved/{item}")
    assert seeded.get("/api/saved").json()["total"] == 0
    assert seeded.get(f"/api/content/{item}").json()["note"] is not None
    assert seeded.put(f"/api/content/{item}/note", json={"body": ""}).json()["note"] is None


def test_search_endpoint(seeded):
    data = seeded.get("/api/search", params={"q": "agent"}).json()
    assert data["total"] == 1 and data["engine"] == "fts5"
    assert any(p["match"] for p in data["items"][0]["title_parts"])


def test_content_filters_and_pagination(seeded):
    assert len(items(seeded, content_type="article", page_size=1)) == 1
    assert items(seeded, topic="ai-agents")[0]["title"] == "Acme agent framework"
    assert items(seeded, source_type="github") == []
    backwards = seeded.get("/api/content", params={"date_from": "2026-12-02", "date_to": "2026-12-01"})
    assert backwards.status_code == 422
    assert seeded.get("/api/content", params={"page_size": 1000}).status_code == 422
    assert seeded.get("/api/content/9999").json()["error"]["code"] == "not_found"


def test_analysis_through_the_api(seeded):
    good, bare = (next(i["id"] for i in items(seeded) if i["title"] == t) for t in ("Acme agent framework", "Quiet headline"))
    assert seeded.post(f"/api/ai/analyse/{bare}").status_code == 422
    assert seeded.post(f"/api/ai/analyse/{good}").status_code == 202
    detail = wait_for(lambda: (d := seeded.get(f"/api/content/{good}").json())["summary"] and d)
    assert detail["summary"]["model"] == "qwen3:4b" and detail["relevance_score"] == 82
    assert seeded.get("/api/ai/status").json()["queue"]["completed"] == 1


def test_everything_else_works_with_ollama_offline(seeded, ollama):
    ollama.online = False
    seeded.app.state.ollama._status = None
    status = seeded.get("/api/ai/status").json()
    assert status["state"] == "offline" and "Start menu" in status["message"]
    refused = seeded.post(f"/api/ai/analyse/{items(seeded)[0]['id']}")
    assert refused.status_code == 503 and refused.json()["error"]["code"] == "ai_unavailable"
    assert seeded.get("/api/dashboard").status_code == seeded.get("/api/trends").status_code == 200
    assert seeded.get("/api/search", params={"q": "agent"}).json()["total"] == 1


def test_missing_model_is_explained(client, ollama):
    ollama.models = []
    status = client.get("/api/ai/status").json()
    assert status["state"] == "model_missing" and "ollama pull qwen3:4b" in status["message"]


def test_research_stream(seeded, ollama):
    ollama.replies = [{"facts": [{"statement": "Acme released a framework.", "sources": [1]}], "interpretation": "i", "gaps": "g"}]
    session = seeded.post("/api/research/sessions").json()["id"]
    reply = seeded.post(f"/api/research/sessions/{session}/messages", json={"question": "What did Acme release?"})
    events = [json.loads(line) for line in reply.text.splitlines()]
    assert events[-1]["type"] == "answer" and events[-1]["message"]["citations"][0]["url"] == "https://news.example.com/1"
    assert len(seeded.get(f"/api/research/sessions/{session}").json()["messages"]) == 2
    assert seeded.post(f"/api/research/sessions/{session}/messages", json={"question": "  "}).status_code == 422
    assert seeded.delete(f"/api/research/sessions/{session}").status_code == 200
    assert seeded.get(f"/api/research/sessions/{session}").status_code == 404


def test_settings_validation(client):
    assert client.patch("/api/settings", json={"ai_model": "llama3.2:3b"}).json()["ai_model"] == "llama3.2:3b"
    assert client.get("/api/settings").json()["ai_model"] == "llama3.2:3b"
    for bad in ({"ai_model": "rm -rf /"}, {"ai_batch_size": 0}, {"ollama_url": "http://evil"}):
        assert client.patch("/api/settings", json=bad).status_code == 422


def test_cleanup_keeps_saved_items(seeded):
    keep = items(seeded)[0]["id"]
    seeded.put(f"/api/saved/{keep}")
    assert seeded.post("/api/system/data/cleanup", json={"older_than_days": 30}).json()["deleted"] == 0
    assert seeded.post("/api/system/data/cleanup", json={"older_than_days": 0}).json()["deleted"] == 1
    assert [i["id"] for i in items(seeded)] == [keep]


def test_other_websites_cannot_change_data(client):
    blocked = client.post("/api/research/sessions", headers={"origin": "https://evil.example"})
    allowed = client.post("/api/research/sessions", headers={"origin": "http://localhost:3000"})
    assert (blocked.status_code, allowed.status_code) == (403, 201)
    assert client.get("/api/system/health", headers={"host": "evil.example"}).status_code == 400
    assert "access-control-allow-origin" not in client.get("/api/settings", headers={"origin": "https://evil.example"}).headers


def test_status_and_docs(client):
    status = client.get("/api/system/status").json()
    assert status["database"] == "sqlite" and status["database_bytes"] > 0 and status["demo"] is False
    assert "/api/search" in client.get("/openapi.json").json()["paths"]
