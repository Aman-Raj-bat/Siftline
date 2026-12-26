from datetime import datetime, timedelta

import pytest

from app.models import ContentItem
from app.services import trends
from app.services.collection import store_items
from app.services.content import ContentFilter
from tests.conftest import make_item

NOW = datetime(2026, 12, 20, 15, 0)


@pytest.fixture
def library(db, source):
    def add(title, days_ago, **extra):
        store_items(db, source, [make_item(title, published_at=NOW - timedelta(days=days_ago), **extra)])

    for n in range(4):
        add(f"Rust compiler release {n}", n)
    add("Rust compiler history", 9)
    for n in range(3):
        add(f"Kubernetes outage report {n}", 8 + n)
    add("Ancient Rust story", 40)
    db.query(ContentItem).update({"collected_at": NOW - timedelta(days=90)})
    db.commit()
    return db


def test_counts_compare_equal_periods(library):
    report = trends.report(library, 7, ContentFilter(), NOW)
    by_slug = {t.slug: t for t in report.topics}
    rust, cloud = by_slug["programming-languages"], by_slug["cloud-infrastructure"]
    assert (rust.count, rust.previous, rust.change_percent) == (4, 1, 300.0)
    assert (cloud.count, cloud.previous, cloud.change_percent) == (0, 3, -100.0)
    assert (report.total, report.previous_total) == (4, 4)


def test_daily_series_covers_every_day_and_adds_up(library):
    report = trends.report(library, 7, ContentFilter(), NOW)
    assert len(report.published) == 7 and report.published[-1].date == "2026-12-20"
    assert [d.count for d in report.published] == [0, 0, 0, 1, 1, 1, 1]
    rust = next(s for s in report.timeline.series if s.slug == "programming-languages")
    assert sum(rust.points) == 4


def test_emerging_keywords_must_have_grown(library):
    words = {k.keyword: k for k in trends.report(library, 7, ContentFilter(), NOW).keywords}
    assert "rust compiler" in words and words["rust compiler"].previous == 1
    assert not any("kubernetes" in w for w in words)


def test_nothing_is_compared_with_a_period_that_was_not_collected(library):
    library.query(ContentItem).update({"collected_at": NOW - timedelta(days=9)})
    library.commit()
    report = trends.report(library, 7, ContentFilter(), NOW)
    assert not report.window.comparison_reliable and "11 December 2026" in report.window.note
    assert {k.previous for k in report.keywords} == {0}
    text = trends.describe_for_model(report)
    assert "previously" not in text and "rose" not in text and "Programming Languages 4" in text


def test_topic_and_source_filters(library, source):
    assert trends.report(library, 30, ContentFilter(topic="cloud-infrastructure"), NOW).total == 3
    assert trends.report(library, 30, ContentFilter(source_id=source.id + 1), NOW).total == 0


def test_short_history_is_flagged(library):
    library.query(ContentItem).update({"collected_at": NOW - timedelta(days=2)})
    library.commit()
    assert trends.make_window(library, 7, NOW).comparison_reliable is False
    library.query(ContentItem).update({"collected_at": NOW - timedelta(days=30)})
    library.commit()
    window = trends.make_window(library, 7, NOW)
    assert window.comparison_reliable and window.note is None
