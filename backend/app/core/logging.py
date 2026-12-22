"""Console plus rotating-file logging."""

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path


def setup_logging(level: str, data_dir: Path) -> None:
    root = logging.getLogger()
    if any(getattr(h, "_siftline", False) for h in root.handlers):
        return
    fmt = logging.Formatter("%(asctime)s %(levelname)-7s %(name)s  %(message)s")
    log_dir = data_dir / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    handlers: list[logging.Handler] = [
        logging.StreamHandler(),
        RotatingFileHandler(
            log_dir / "siftline.log", maxBytes=1_000_000, backupCount=3, encoding="utf-8"
        ),
    ]
    for handler in handlers:
        handler.setFormatter(fmt)
        handler._siftline = True  # type: ignore[attr-defined]
        root.addHandler(handler)
    root.setLevel(level.upper())
    # These narrate every request/tick at INFO, which buries the useful lines.
    for noisy in ("httpx", "httpcore", "apscheduler", "alembic"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
