"""Process configuration, read from environment variables or a .env file.

Only things that must be known before the database opens (or that would be unsafe to
change from a browser, like the Ollama address) live here. Everything a user may
change while the app runs is stored in the database: see services/settings.py.
"""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SIFTLINE_",
        env_file=(REPO_DIR / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Storage. Demo mode uses its own database file so sample rows never mix with real ones.
    data_dir: Path = BACKEND_DIR / "data"
    database_url: str | None = None
    demo: bool = False

    # Local AI. The address is environment-only: letting a web page change it would
    # turn the backend into a request proxy.
    ollama_url: str = "http://127.0.0.1:11434"
    ai_model: str = "qwen3:4b"
    ai_fallback_model: str = "qwen3:1.7b"
    ai_timeout_seconds: float = 240
    ai_context_tokens: int = Field(default=4096, ge=2048, le=32768)

    # Optional. Raises GitHub's anonymous limits; never required, logged or returned.
    github_token: str | None = Field(default=None, repr=False)

    # Web server boundaries for a single-user local app.
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    allowed_hosts: str = "localhost,127.0.0.1"

    scheduler_enabled: bool = True
    log_level: str = "INFO"

    # Lets trusted feeds on a home network be collected. Off by default (SSRF protection).
    allow_private_feeds: bool = False

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        name = "siftline-demo.db" if self.demo else "siftline.db"
        return f"sqlite:///{(self.data_dir / name).as_posix()}"

    @property
    def origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def host_list(self) -> list[str]:
        return [h.strip() for h in self.allowed_hosts.split(",") if h.strip()]


@lru_cache
def get_config() -> Settings:
    return Settings()
