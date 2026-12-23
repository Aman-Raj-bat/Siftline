"""Shared fixtures. Every test gets its own database file and a fake internet and Ollama."""

import json
import os
import tempfile
from collections.abc import Callable, Iterator

# Set before the app is imported so nothing ever touches real data or a real .env.
os.environ["SIFTLINE_DATA_DIR"] = tempfile.mkdtemp(prefix="siftline-tests-")
os.environ["SIFTLINE_SCHEDULER_ENABLED"] = "false"
os.environ["SIFTLINE_DEMO"] = "false"
os.environ["SIFTLINE_AI_MODEL"] = "qwen3:4b"
os.environ["SIFTLINE_AI_FALLBACK_MODEL"] = "qwen3:1.7b"
os.environ["SIFTLINE_GITHUB_TOKEN"] = ""

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import main
from app.connectors.base import NormalisedItem
from app.core.net import Fetcher
from app.database.fts import ensure_index
from app.database.migrate import upgrade_to_head
from app.database.session import SessionLocal, get_engine, init_engine
from app.models import Source
from app.services.collection import CollectionManager
from app.services.ollama import OllamaClient
from app.services.topics import sync_topics

GOOD_ANALYSIS = {
    "short_summary": "A new open-source agent framework was released.",
    "detailed_summary": "The project released an agent framework. It adds sandboxing and a plugin system for tools.",
    "key_takeaways": ["Adds sandboxing", "Ships a plugin system"],
    "topics": ["AI Agents", "Open Source"],
    "keywords": ["agent framework", "sandboxing", "plugins"],
    "entities": [{"name": "Acme", "type": "organisation"}],
    "relevance_score": 82,
}


@pytest.fixture(autouse=True)
def _no_real_network(monkeypatch):
    """Fail loudly if a test tries to resolve a real hostname."""
    def blocked(host, *args, **kwargs):
        raise AssertionError(f"Test tried to reach the network: {host}")

    monkeypatch.setattr("app.core.net.socket.getaddrinfo", blocked)


@pytest.fixture
def engine(tmp_path):
    engine = init_engine(f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    upgrade_to_head()
    ensure_index(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine) -> Iterator[Session]:
    with SessionLocal() as session:
        sync_topics(session)
        yield session


@pytest.fixture
def source(db) -> Source:
    row = Source(name="Test Feed", type="rss", url="https://feed.example.com/rss", config={"limit": 50})
    db.add(row)
    db.commit()
    return row


def make_item(title: str, **values) -> NormalisedItem:
    slug = "-".join(title.lower().split())
    return NormalisedItem(**{
        "title": title, "url": f"https://example.com/{slug}", "content": "", "content_type": "article", **values,
    })


class FakeOllama:
    """Stands in for the Ollama server. Queue replies as dicts, strings or HTTP status codes."""

    def __init__(self) -> None:
        self.online = True
        self.models = ["qwen3:4b", "qwen3:1.7b"]
        self.replies: list = []
        self.requests: list[dict] = []
        self.unloaded: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if not self.online:
            raise httpx.ConnectError("refused", request=request)
        path = request.url.path
        if path == "/api/version":
            return httpx.Response(200, json={"version": "0.0.0-test"})
        if path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": m, "size": 1000} for m in self.models]})
        if path == "/api/ps":
            return httpx.Response(200, json={"models": []})
        if path == "/api/generate":
            self.unloaded.append(json.loads(request.content)["model"])
            return httpx.Response(200, json={})
        assert path == "/api/chat"
        self.requests.append(json.loads(request.content))
        reply = self.replies.pop(0) if self.replies else GOOD_ANALYSIS
        if isinstance(reply, int):
            return httpx.Response(reply, text="model requires more system memory")
        text = reply if isinstance(reply, str) else json.dumps(reply)
        pieces = [text[i : i + 20] for i in range(0, len(text), 20)] or [""]
        lines = [json.dumps({"message": {"content": p}, "done": False}) for p in pieces]
        lines.append(json.dumps({"message": {"content": ""}, "done": True, "done_reason": "stop"}))
        return httpx.Response(200, text="\n".join(lines))


@pytest.fixture
def ollama() -> FakeOllama:
    return FakeOllama()


@pytest.fixture
def ollama_client(ollama) -> OllamaClient:
    return OllamaClient(transport=httpx.MockTransport(ollama))


def fake_fetcher(handler: Callable[[httpx.Request], httpx.Response]) -> Callable[[], Fetcher]:
    return lambda: Fetcher(transport=httpx.MockTransport(handler))


class FakeWeb:
    """Maps URL prefixes to responses for collectors."""

    def __init__(self) -> None:
        self.pages: dict[str, httpx.Response | Callable] = {}
        self.seen: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.seen.append(request)
        for prefix in sorted(self.pages, key=len, reverse=True):
            if str(request.url).startswith(prefix):
                page = self.pages[prefix]
                return page(request) if callable(page) else page
        return httpx.Response(404)


@pytest.fixture
def web() -> FakeWeb:
    return FakeWeb()


@pytest.fixture
def client(engine, ollama, web, monkeypatch) -> Iterator[TestClient]:
    """The whole app, with only the network and the model replaced."""
    monkeypatch.setattr(main, "OllamaClient", lambda: OllamaClient(transport=httpx.MockTransport(ollama)))
    monkeypatch.setattr(main, "CollectionManager", lambda: CollectionManager(fake_fetcher(web)))
    monkeypatch.setattr("app.services.sources.Fetcher", lambda **_: fake_fetcher(web)())
    monkeypatch.setattr("app.services.sources.validate_public_url", lambda url: url)
    monkeypatch.setattr(main, "seed_default_sources", lambda _db: None)
    with TestClient(main.app, base_url="http://localhost:8000") as test_client:
        yield test_client


RSS = """<?xml version="1.0"?><rss version="2.0"><channel><title>Example News</title>
{items}</channel></rss>"""


def rss(*entries: tuple[str, str, str]) -> httpx.Response:
    items = "".join(
        f"<item><title>{t}</title><link>{u}</link><description>{d}</description>"
        "<pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate></item>"
        for t, u, d in entries
    )
    return httpx.Response(200, text=RSS.format(items=items), headers={"content-type": "application/rss+xml"})


__all__ = ["GOOD_ANALYSIS", "FakeOllama", "FakeWeb", "fake_fetcher", "get_engine", "make_item", "rss"]
