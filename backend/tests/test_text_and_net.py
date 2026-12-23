import socket

import httpx
import pytest

from app.core import net
from app.core.net import Fetcher, FetchError, UnsafeURL, validate_public_url
from app.core.text import canonical_url, content_hash, extract_keywords, html_to_text, plain_text


@pytest.mark.parametrize(("raw", "expected"), [
    ("http://www.Example.com/a/?utm_source=x&b=2&a=1#frag", "https://example.com/a?a=1&b=2"),
    ("https://arxiv.org/pdf/2401.00001v3.pdf", "https://arxiv.org/abs/2401.00001"),
    ("http://arxiv.org/abs/2401.00001v1", "https://arxiv.org/abs/2401.00001"),
    ("https://github.com/Acme/Repo/", "https://github.com/acme/repo"),
    ("https://example.com:8443//x//", "https://example.com:8443/x"),
])
def test_canonical_url(raw, expected):
    assert canonical_url(raw) == expected


@pytest.mark.parametrize("raw", ["javascript:alert(1)", "ftp://example.com/x", "", "/relative"])
def test_canonical_url_rejects_unusable_addresses(raw):
    with pytest.raises(ValueError):
        canonical_url(raw)


def test_html_is_reduced_to_text():
    text = html_to_text("<p>Hello&nbsp;<b>world</b></p><script>alert(1)</script><p>Bye\u202e</p><img src=x onerror=y>")
    assert text == "Hello world\n\nBye"


ARTICLE = """<h2>Set <em>up</em></h2><p>Run <code>pip install</code> first.</p>
<ul><li><p>One</p></li><li>Two</li></ul><ol><li>First</li><li>Then</li></ol>
<pre><code>def f():
    return 1</code></pre><h4>Notes</h4><p>Done</p><script>x()</script>"""


def test_structure_survives_as_light_markup():
    text = html_to_text(ARTICLE, structure=True)
    assert text == (
        "## Set up\n\nRun `pip install` first.\n\n- One\n\n- Two\n\n1. First\n2. Then\n\n"
        "```\ndef f():\n    return 1\n```\n\n### Notes\n\nDone"
    )
    plain = plain_text(text)
    assert "#" not in plain and "`" not in plain and "- One" not in plain and "    return 1" in plain


def test_hash_ignores_formatting_but_not_short_repeats():
    body = "The same article text, long enough to count. " * 6
    assert content_hash("Title", body, "https://a.com") == content_hash("title", body.upper(), "https://b.com")
    assert content_hash("Ask HN: Who is hiring?", "", "https://a.com") != content_hash(
        "Ask HN: Who is hiring?", "", "https://b.com"
    )


def test_keywords_prefer_title_phrases():
    words = extract_keywords("Vector search in SQLite", "SQLite gains vector search. Vector search is fast.")
    assert "vector search" in words and "sqlite" in words


def resolve_to(monkeypatch, *addresses):
    def fake(host, port, **_):
        return [
            (socket.AF_INET6 if ":" in a else socket.AF_INET, socket.SOCK_STREAM, 6, "", (a, port)) for a in addresses
        ]
    monkeypatch.setattr(net.socket, "getaddrinfo", fake)


@pytest.mark.parametrize("address", [
    "127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "0.0.0.0", "100.64.0.1",
    "224.0.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1",
])
def test_private_addresses_are_refused(monkeypatch, address):
    resolve_to(monkeypatch, address)
    with pytest.raises(UnsafeURL):
        validate_public_url("https://sneaky.example.com/feed")


def test_one_private_answer_among_public_ones_is_refused(monkeypatch):
    resolve_to(monkeypatch, "93.184.216.34", "10.0.0.1")
    with pytest.raises(UnsafeURL):
        validate_public_url("https://mixed.example.com/feed")


def test_public_address_is_accepted(monkeypatch):
    resolve_to(monkeypatch, "93.184.216.34")
    assert validate_public_url(" https://example.com/feed ") == "https://example.com/feed"


@pytest.mark.parametrize("url", [
    "file:///etc/passwd", "gopher://example.com", "https://user:pw@example.com/", "https://example.com:22/", "https://", "http://[",
])
def test_unsafe_url_shapes_are_refused(monkeypatch, url):
    resolve_to(monkeypatch, "93.184.216.34")
    with pytest.raises(UnsafeURL):
        validate_public_url(url)


def test_connections_are_checked_again_at_connect_time(monkeypatch):
    """The real transport refuses a host whose DNS answer turned private after validation."""
    resolve_to(monkeypatch, "127.0.0.1")
    with Fetcher(retries=0) as fetcher, pytest.raises(FetchError, match="private or local"):
        fetcher.get("http://rebound.example.com/")


def test_retries_then_succeeds():
    replies = iter([httpx.Response(503), httpx.Response(500), httpx.Response(200, text="ok")])
    with Fetcher(httpx.MockTransport(lambda _: next(replies))) as fetcher:
        assert fetcher.get("https://example.com").text == "ok"


def test_client_errors_are_not_retried():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(404)

    with Fetcher(httpx.MockTransport(handler)) as fetcher, pytest.raises(FetchError, match="404"):
        fetcher.get("https://example.com")
    assert len(calls) == 1


def test_long_retry_after_is_respected_by_giving_up():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(429, headers={"retry-after": "3600"})

    with Fetcher(httpx.MockTransport(handler)) as fetcher, pytest.raises(FetchError, match="rate limit"):
        fetcher.get("https://example.com")
    assert len(calls) == 1


def test_oversized_responses_are_dropped(monkeypatch):
    monkeypatch.setattr(net, "MAX_BYTES", 100)
    with Fetcher(httpx.MockTransport(lambda _: httpx.Response(200, content=b"x" * 500))) as fetcher:
        with pytest.raises(FetchError, match="larger"):
            fetcher.get("https://example.com")
