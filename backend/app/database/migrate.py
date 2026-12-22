"""Applies Alembic migrations at startup so there is no separate setup step."""

from alembic import command
from alembic.config import Config

from app.core.config import BACKEND_DIR
from app.database.session import get_engine


def upgrade_to_head() -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    with get_engine().begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
