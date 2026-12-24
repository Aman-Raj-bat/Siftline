"""Source connectors. Adding a source type means adding one module and one registry line."""

from app.connectors.arxiv import ArxivConnector
from app.connectors.base import Connector, NormalisedItem
from app.connectors.github import GitHubConnector
from app.connectors.hackernews import HackerNewsConnector
from app.connectors.rss import RSSConnector

CONNECTORS: dict[str, Connector] = {
    c.type: c for c in (RSSConnector(), GitHubConnector(), HackerNewsConnector(), ArxivConnector())
}

__all__ = ["CONNECTORS", "Connector", "NormalisedItem"]
