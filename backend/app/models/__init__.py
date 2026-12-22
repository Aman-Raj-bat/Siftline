"""Database tables. Import from here so every table is registered with the metadata."""

from app.models.base import Base
from app.models.content import ContentItem, ContentSummary, ContentTopic, SavedItem, Topic, UserNote
from app.models.research import ResearchCitation, ResearchMessage, ResearchSession
from app.models.source import CollectionJob, Source
from app.models.system import SystemSetting

__all__ = [
    "Base", "CollectionJob", "ContentItem", "ContentSummary", "ContentTopic", "ResearchCitation",
    "ResearchMessage", "ResearchSession", "SavedItem", "Source", "SystemSetting", "Topic", "UserNote",
]
