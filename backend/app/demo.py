"""Demo data: invented sample items for screenshots and trying the interface.

Run with SIFTLINE_DEMO=true. Demo mode uses its own database file, turns off scheduled
collection, and the interface shows a "Demo data" banner on every page. Links point at
example.com, which is reserved for documentation.
"""

import random
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.connectors.base import NormalisedItem
from app.core.time import utcnow
from app.models import CollectionJob, ContentItem, SavedItem, Source, UserNote
from app.services.analysis import AnalysisResult, save_result
from app.services.collection import store_items

DEMO_MODEL = "demo sample (not AI)"

# (subject, what happened, topic, keyword)
STORIES = [
    ("Lantern", "an agent framework that asks before it edits files", "AI Agents", "agent framework"),
    ("Quillgate", "a coding agent that runs its tools in a sandbox", "AI Agents", "coding agent"),
    ("Tessel DB", "an embedded database with incremental views", "Databases & Data", "embedded database"),
    ("Harbor Lane", "a self-hosted deployment tool for small teams", "Cloud & Infrastructure", "self-hosted"),
    ("Fernwood", "a compact language model that runs on laptops", "Language Models", "local models"),
    ("Pinwheel", "a terminal editor with structural search", "Developer Tools", "terminal editor"),
    ("Saltmarsh", "a memory-safe parser generator written in Rust", "Programming Languages", "rust"),
    ("Copperleaf", "a browser devtool for tracing slow renders", "Web Development", "browser devtool"),
    ("Nightjar", "an audit of three popular password managers", "Security & Privacy", "password managers"),
    ("Millstone", "a RISC-V board aimed at classrooms", "Hardware & Chips", "risc-v"),
    ("Orrery", "an open dataset of telescope calibration images", "Science", "open dataset"),
    ("Kestrel", "a method for checking citations in generated text", "Language Models", "citation checking"),
]
ANGLES = [
    ("article", "{0} releases {1}", "The team behind {0} has released {1}. The announcement covers how it works, what it costs to run, and which parts are still unfinished. Early users praised the documentation and asked for better Windows support."),
    ("repository", "demo-labs/{2}", "{0} is {1}. The repository includes a quick start, a small set of examples and a roadmap. Recent commits focus on test coverage and a smaller install."),
    ("paper", "Evaluating {0}: a study of {1}", "We evaluate {0}, {1}. Across four tasks we measure accuracy, cost and failure cases, and compare against two simple baselines. The method helps most when inputs are short, and we describe where it does not help."),
    ("story", "Show HN: {0}, {1}", "I built {0}, {1}, because the tools I used were too slow for daily work. It is free to use and I would like feedback on the design. The write-up explains the main trade-offs."),
]
SOURCES = {
    "article": ("Demo Journal", "rss", "https://example.com/demo/feed.xml", {"limit": 50}),
    "repository": ("Demo GitHub", "github", "", {"window_days": 14, "min_stars": 50}),
    "paper": ("Demo arXiv", "arxiv", "", {"categories": ["cs.AI"], "limit": 50}),
    "story": ("Demo Hacker News", "hackernews", "", {"list": "top", "limit": 60}),
}


def seed_demo(db: Session) -> None:
    rng = random.Random(7)  # the same demo every time
    now = utcnow().replace(minute=0, second=0, microsecond=0)
    for source in db.scalars(select(Source)):
        db.delete(source)
    db.flush()
    sources = {}
    for kind, (name, type_, url, config) in SOURCES.items():
        sources[kind] = Source(
            name=name, type=type_, url=url, config=config, created_at=now - timedelta(days=60),
            last_run_at=now, last_success_at=now,
        )
        db.add(sources[kind])
    db.flush()

    batches: dict[tuple[str, int], list[tuple[NormalisedItem, str, str]]] = {}
    number = 0
    for angle_index, (kind, title, body) in enumerate(ANGLES):
        for index, (subject, what, topic, keyword) in enumerate(STORIES):
            for repeat in range(3):
                number += 1
                # AI topics cluster in recent days so the trend views have something to show.
                recent = topic in ("AI Agents", "Language Models")
                days = rng.triangular(0, 58, 4 if recent else 25)
                name = subject if repeat == 0 else f"{subject} {repeat + 1}"
                slug = name.lower().replace(" ", "-")
                item = NormalisedItem(
                    title=title.format(name, what, slug), content=body.format(name, what, slug),
                    url=f"https://example.com/demo/{kind}/{slug}-{angle_index}{index}",
                    author="Demo author", content_type=kind, tags=[keyword],
                    published_at=now - timedelta(days=days),
                    extra={
                        "repository": {
                            "stars": rng.randint(60, 9000), "forks": rng.randint(3, 400),
                            "language": rng.choice(["Rust", "Python", "TypeScript"]), "description": what,
                        },
                        "story": {"score": rng.randint(20, 700), "comments": rng.randint(2, 300)},
                        "paper": {"categories": ["cs.AI"]},
                    }.get(kind, {}),
                )
                batches.setdefault((kind, int(days)), []).append((item, topic, keyword))

    for (kind, days), batch in sorted(batches.items(), key=lambda pair: -pair[0][1]):
        source = sources[kind]
        when = now - timedelta(days=days)
        stored = store_items(db, source, [item for item, _, _ in batch])
        db.add(CollectionJob(
            source_id=source.id, source_name=source.name, source_type=source.type, trigger="scheduled",
            status="succeeded", created_at=when, started_at=when, finished_at=when + timedelta(seconds=4),
            fetched=len(batch) + 12, created=stored.created, duplicates=12,
        ))
        for item_id, (item, topic, keyword) in zip(stored.ids, batch, strict=False):
            row = db.get_one(ContentItem, item_id)
            row.collected_at = when
            if rng.random() < 0.6:
                first, _, rest = item.content.partition(". ")
                save_result(db, row, AnalysisResult(
                    short_summary=first + ".", detailed_summary=item.content,
                    key_takeaways=[s.strip().rstrip(".") + "." for s in rest.split(". ") if s.strip()][:3] or [first],
                    topics=[topic], keywords=[keyword, "demo"], entities=[],
                    relevance_score=rng.randint(35, 95),
                ), DEMO_MODEL, 0, False)
                row.summary.generated_at = when
            if rng.random() < 0.07:
                row.saved = SavedItem(created_at=when)
                if rng.random() < 0.6:
                    row.note = UserNote(body="Demo note: compare this with the other tools in this area.")
    db.flush()
