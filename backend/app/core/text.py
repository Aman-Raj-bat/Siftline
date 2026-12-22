"""Cleaning, canonical URLs, hashes and keyword extraction. All deterministic, no AI."""

import hashlib
import re
import unicodedata
import warnings
from collections import Counter
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from bs4 import BeautifulSoup, MarkupResemblesLocatorWarning

warnings.filterwarnings("ignore", category=MarkupResemblesLocatorWarning)

_TRACKING = re.compile(
    r"^(utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|ref_src|cmpid|_hsenc|_hsmi)$", re.I
)
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]")
_BLOCKS = ["p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "tr", "br"]

MAX_CONTENT_CHARS = 60_000


def canonical_url(url: str) -> str:
    """The same page always maps to the same string, however it was linked."""
    parts = urlsplit(url.strip())
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        raise ValueError("Item has no usable web address")
    host = parts.hostname.lower().removeprefix("www.")
    if parts.port and parts.port not in (80, 443):
        host = f"{host}:{parts.port}"
    path = re.sub(r"/{2,}", "/", parts.path).rstrip("/")
    if host == "arxiv.org":  # /pdf/1234.5678v2 and /abs/1234.5678 are one paper
        path = re.sub(r"^/pdf/", "/abs/", path).removesuffix(".pdf")
        path = re.sub(r"v\d+$", "", path)
    if host == "github.com":
        path = path.lower()  # GitHub paths to repositories ignore case
    query = urlencode(
        sorted((k, v) for k, v in parse_qsl(parts.query, True) if not _TRACKING.match(k))
    )
    return urlunsplit(("https", host, path, query, ""))


def clean_text(value: str | None, limit: int | None = None) -> str:
    """One line of plain text."""
    if not value:
        return ""
    value = _CONTROL.sub("", unicodedata.normalize("NFC", value))
    value = re.sub(r"\s+", " ", value).strip()
    return shorten(value, limit) if limit else value


def shorten(value: str, limit: int) -> str:
    if len(value) <= limit:
        return value
    cut = value[: limit - 1]
    return (cut.rsplit(" ", 1)[0] if " " in cut[limit // 2 :] else cut).rstrip(" ,;:.") + "…"


_HEADINGS = {"h1": "## ", "h2": "## ", "h3": "### ", "h4": "### ", "h5": "### ", "h6": "### "}


def _mark_structure(soup: BeautifulSoup) -> list[str]:
    """Write headings, lists and code as light markup. Returns the code blocks, which keep their spacing."""
    code: list[str] = []
    for tag in soup.find_all("pre"):
        body = _CONTROL.sub("", tag.get_text()).replace("\r\n", "\n").replace("```", "").strip("\n")
        tag.clear()
        if body.strip():
            tag.append(f"\ue002{len(code)}\ue003")
            code.append(f"```\n{body}\n```")
    for tag in soup.find_all("code"):
        text = " ".join(tag.get_text().split()).replace("`", "")
        tag.string = f"`{text}`" if text else ""
    for tag in soup.find_all(list(_HEADINGS)):
        text = " ".join(tag.get_text().split())
        tag.string = _HEADINGS[tag.name] + text if text else ""
    for parent in soup.find_all(["ul", "ol"]):
        for n, entry in enumerate(parent.find_all("li", recursive=False), 1):
            # The marker has to touch the first words, even when they sit inside a paragraph.
            first = next((s for s in entry.find_all(string=True) if s.strip()), None)
            if first is not None:
                first.replace_with((f"{n}. " if parent.name == "ol" else "- ") + first.lstrip())
        parent.append("\n\n")
        parent.insert(0, "\n")
    return code


def plain_text(value: str | None) -> str:
    """The same text without the light markup, for previews, matching and fingerprints."""
    value = re.sub(r"^(?:#{2,3} |- |```$)", "", value or "", flags=re.M)
    return re.sub(r"`([^`\n]+)`", r"\1", value)


def html_to_text(value: str | None, structure: bool = False) -> str:
    """Drop all markup and scripts; keep paragraph breaks. Output is never treated as HTML.

    With structure, headings, lists and code survive as light markup: ##, -, 1. and ```.
    """
    code: list[str] = []
    if not value:
        return ""
    if "<" in value or "&" in value:
        soup = BeautifulSoup(value[:1_000_000], "html.parser")
        for tag in soup(["script", "style", "noscript", "iframe", "template", "svg", "form"]):
            tag.decompose()
        if structure:
            code = _mark_structure(soup)
        for tag in soup.find_all(_BLOCKS):
            tag.append("\n\n" if tag.name not in ("br", "li" if structure else "br") else "\n")
        value = soup.get_text()
    value = _CONTROL.sub("", unicodedata.normalize("NFC", value))
    value = re.sub(r"[^\S\n]+", " ", value)
    value = re.sub(r" ?\n ?", "\n", value)
    value = re.sub(r"\n{3,}", "\n\n", value).strip()
    if code:
        value = re.sub("\ue002(\\d+)\ue003", lambda m: code[int(m[1])], value)
    return value[:MAX_CONTENT_CHARS]


def content_hash(title: str, body: str, url: str) -> str:
    """Fingerprint for spotting the same text published at two addresses.

    Short items ("Ask HN: Who is hiring?") legitimately repeat, so their URL is included.
    """
    words = " ".join(re.findall(r"\w+", f"{title} {body}".lower()))
    if len(body) < 200:
        words += f" {url}"
    return hashlib.sha256(words.encode()).hexdigest()


STOPWORDS = frozenset(
    """a about above across after again against all almost along already also although always am among an and
    another any anyone anything are aren't around as at away back be became because become been before behind being below
    best better between beyond big both but by came can can't cannot case come comes coming could day days did didn't
    different do does doesn't doing don't done down during each early either else end enough entire even ever every
    everyone everything example far few finally find first five for four from full further gave get gets getting
    give given go goes going good got great had hard has have haven't having he help her here hers high him his how
    however i i'm i've if in including instead into is isn't it it's its itself just keep kind know known large last
    later latest least less let let's life like likely little long look looking lot low made main make makes making many may
    maybe me means might mind month months more most much must my myself near need needs never new next no non nor not
    nothing now number of off often old on once one only onto open or other others our out over own part parts past
    people per place point possible put quite rather re read real really recent recently right run running said same say says second see
    seen set several shall she should show shows side simple since single six small so some something soon start started still
    such sure take taken takes ten than that that's the their them then there these they they're thing things think
    this those though three through time times to today together too top toward towards try trying turn two under
    until up upon us use used useful user users using various very via want wants was way ways we week weeks well went were
    what what's when where whether which while who whole whose why will with within without won't work working works world would
    year years yes yet you you're your yours http https www com org html amp nbsp paper papers propose proposed show shown results
    result based approach method methods study studies introduce present novel article post blog news update hn ask launch tell
    demonstrate achieve existing significant significantly across however state art ii iii et al eg ie don doesn didn isn aren won ve ll couldn wasn""".split()
)

_TOKEN = re.compile(r"[A-Za-z][A-Za-z0-9+#\-]*[A-Za-z0-9+#]|[A-Za-z]")


def _tokens(text: str) -> list[str]:
    return [t.strip("-") for t in _TOKEN.findall(text.replace("’", "'").replace("'s", ""))]


def extract_keywords(title: str, body: str = "", tags: list[str] | None = None, limit: int = 8) -> list[str]:
    """Frequency-ranked words and two-word phrases, with title and source tags weighted up."""
    scores: Counter[str] = Counter()
    for tag in tags or []:
        tag = clean_text(tag.replace("-", " ").replace("_", " ")).lower()
        if 2 < len(tag) <= 40 and tag not in STOPWORDS:
            scores[tag] += 4
    for text, weight in ((title, 3), (body[:4000], 1)):
        for sentence in re.split(r"[.!?;:,()\[\]\"“”|\n—–/]+", text):
            words = [w.lower() for w in _tokens(sentence)]
            keep = [w if len(w) > 2 and w not in STOPWORDS else "" for w in words]
            for i, word in enumerate(keep):
                if not word:
                    continue
                scores[word] += weight
                if i + 1 < len(keep) and keep[i + 1]:
                    scores[f"{word} {keep[i + 1]}"] += weight * 1.5
    chosen: list[str] = []
    for word, score in scores.most_common(60):
        if score < 2 and len(chosen) >= 3:
            break
        # Skip a word already covered by a chosen phrase, and the other way round.
        if any(set(word.split()) & set(c.split()) for c in chosen):
            continue
        chosen.append(word)
        if len(chosen) == limit:
            break
    return chosen
