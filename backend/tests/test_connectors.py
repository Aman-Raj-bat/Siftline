import httpx
import pytest

from app.connectors import CONNECTORS
from app.connectors.arxiv import ArxivConfig
from app.core.net import FetchError
from tests.conftest import fake_fetcher, rss

ATOM = """<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>
<entry><title>Relative link</title><link href="/post/1"/><id>tag:1</id><updated>2026-12-01T08:00:00Z</updated>
<content type="html">&lt;p&gt;Body &lt;script&gt;bad()&lt;/script&gt;text&lt;/p&gt;</content></entry></feed>"""

ARXIV = """<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
<title>arXiv</title><entry><id>http://arxiv.org/abs/2612.00001v2</id><published>2026-12-01T00:00:00Z</published>
<updated>2026-12-02T00:00:00Z</updated><title>Small
  Models</title><summary>  We study small
  models.</summary><author><name>Ada One</name></author><author><name>Bo Two</name></author>
<link href="http://arxiv.org/pdf/2612.00001v2" rel="related" type="application/pdf"/>
<category term="cs.CL"/><category term="cs.AI"/></entry></feed>"""


def collect(kind, handler, url="", **config):
    with fake_fetcher(handler)() as fetcher:
        return CONNECTORS[kind].collect(fetcher, url, config)


def test_rss_normalises_and_skips_invalid_entries():
    page = rss(
        ("Good &amp; new", "https://example.com/1", "&lt;b&gt;Bold&lt;/b&gt; text"),
        ("Bad link", "javascript:alert(1)", "x"),
    )
    result = collect("rss", lambda _: page, "https://example.com/feed")
    assert (result.fetched, result.invalid) == (2, 1)
    item = result.items[0]
    assert (item.title, item.content, item.content_type) == ("Good & new", "Bold text", "article")
    assert item.published_at.isoformat() == "2026-12-01T10:00:00"


def test_atom_resolves_relative_links_and_strips_scripts():
    result = collect("rss", lambda _: httpx.Response(200, text=ATOM), "https://blog.example.com/atom")
    assert result.items[0].url == "https://blog.example.com/post/1"
    assert "bad()" not in result.items[0].content


def test_rss_rejects_a_web_page():
    with pytest.raises(FetchError, match="valid RSS"):
        collect("rss", lambda _: httpx.Response(200, text="<html><body>Hi</body></html>"), "https://example.com")


def test_feed_check_follows_an_advertised_feed():
    def handler(request):
        if request.url.path == "/feed":
            return rss(("A", "https://example.com/a", "b"))
        return httpx.Response(200, text='<link rel="alternate" type="application/rss+xml" href="/feed">')

    with fake_fetcher(handler)() as fetcher:
        info = CONNECTORS["rss"].check(fetcher, "https://example.com/")
    assert (info.url, info.title, info.entries) == ("https://example.com/feed", "Example News", 1)


def test_github_builds_the_query_and_reads_repositories():
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json={"items": [{
            "full_name": "acme/agent", "html_url": "https://github.com/acme/agent", "description": "An agent",
            "language": "Python", "stargazers_count": 1200, "forks_count": 10, "topics": ["ai-agents"],
            "created_at": "2026-12-01T00:00:00Z", "pushed_at": "2026-12-02T00:00:00Z", "owner": {"login": "acme"},
        }, {"full_name": "broken"}]})

    result = collect("github", handler, language="Python", min_stars=100)
    query = seen[0].url.params["q"]
    assert 'language:"Python"' in query and "stars:>=100" in query and "created:>=" in query
    assert "authorization" not in seen[0].headers
    assert result.invalid == 1
    assert result.items[0].extra["stars"] == 1200 and result.items[0].tags == ["ai-agents"]


def test_github_rate_limit_is_explained():
    limited = httpx.Response(403, headers={"x-ratelimit-remaining": "0"})
    with pytest.raises(FetchError, match="rate limit"):
        collect("github", lambda _: limited)


def test_hackernews_pages_through_stories_and_skips_dead_ones():
    def handler(request):
        if request.url.path.endswith("topstories.json"):
            return httpx.Response(200, json=list(range(1, 100)))
        number = int(request.url.path.split("/")[-1].removesuffix(".json"))
        story = {"id": number, "type": "story", "title": f"Story {number}", "time": 1796000000, "by": "ann",
                 "score": number, "descendants": 3}
        if number == 2:
            return httpx.Response(200, json={**story, "dead": True})
        if number == 3:
            return httpx.Response(200, text="null")
        return httpx.Response(200, json=story | ({"url": f"https://example.com/{number}"} if number != 4 else {}))

    result = collect("hackernews", handler, limit=45)
    assert len(result.items) == 43
    by_title = {i.title: i for i in result.items}
    assert by_title["Story 4"].url == "https://news.ycombinator.com/item?id=4"
    assert by_title["Story 5"].extra["score"] == 5


def test_arxiv_normalises_papers():
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, text=ARXIV)

    result = collect("arxiv", handler, categories=["cs.CL", "cs.AI"])
    assert seen[0].url.params["search_query"] == "cat:cs.CL OR cat:cs.AI"
    item = result.items[0]
    assert item.title == "Small Models" and item.content == "We study small models."
    assert item.author == "Ada One, Bo Two" and item.extra["categories"] == ["cs.CL", "cs.AI"]
    assert item.canonical_url == "https://arxiv.org/abs/2612.00001"


def test_arxiv_rejects_bad_categories():
    with pytest.raises(ValueError, match="not an arXiv category"):
        ArxivConfig(categories=["cs.AI OR all:x"])


def test_implausible_dates_become_unknown():
    from tests.conftest import make_item

    assert make_item("Old", published_at="1970-01-01T00:00:00Z").published_at is None
    assert make_item("Future", published_at="2999-01-01T00:00:00Z").published_at is None
