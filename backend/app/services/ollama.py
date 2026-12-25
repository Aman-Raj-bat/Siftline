"""A small client for Ollama's local HTTP API.

One lock covers all generation: a 4 GB GPU cannot hold two models, and two answers at
once would only make both slower.
"""

import json
import logging
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field

import httpx

from app.core.config import get_config
from app.core.errors import AIUnavailable

log = logging.getLogger("siftline.ai")

START_HINT = (
    "Ollama is not running. Open the Ollama app from the Start menu (or run “ollama serve” in a "
    "terminal), then try again."
)


class ModelError(RuntimeError):
    """The model answered badly or not at all. Worth retrying or trying another model."""


@dataclass
class OllamaStatus:
    reachable: bool
    version: str | None = None
    models: list[dict] = field(default_factory=list)
    loaded: list[dict] = field(default_factory=list)

    def has(self, name: str) -> bool:
        wanted = name if ":" in name else f"{name}:latest"
        return any(m["name"] == wanted for m in self.models)


class OllamaClient:
    def __init__(self, transport: httpx.BaseTransport | None = None):
        config = get_config()
        self._timeout = config.ai_timeout_seconds
        self._context = config.ai_context_tokens
        self._http = httpx.Client(
            base_url=config.ollama_url.rstrip("/"), transport=transport, trust_env=False,
            timeout=httpx.Timeout(self._timeout, connect=2),
        )
        self._busy = threading.Lock()
        self._status: OllamaStatus | None = None
        self._status_at = 0.0
        self._last_model: str | None = None

    def close(self) -> None:
        self._http.close()

    @property
    def busy(self) -> bool:
        return self._busy.locked()

    def status(self, fresh: bool = False) -> OllamaStatus:
        """Version, installed models and loaded models. Cached briefly because the UI polls."""
        if not fresh and self._status and time.monotonic() - self._status_at < 5:
            return self._status
        try:
            quick = httpx.Timeout(4, connect=1)
            version = self._http.get("/api/version", timeout=quick).raise_for_status().json()["version"]
            models = [
                {
                    "name": m["name"], "size_bytes": m.get("size", 0),
                    "parameters": (m.get("details") or {}).get("parameter_size"),
                }
                for m in self._http.get("/api/tags", timeout=quick).raise_for_status().json()["models"]
            ]
            loaded = [
                {
                    "name": m["name"], "size_bytes": m.get("size", 0),
                    "gpu_percent": round(100 * m.get("size_vram", 0) / m["size"]) if m.get("size") else 0,
                }
                for m in self._http.get("/api/ps", timeout=quick).raise_for_status().json()["models"]
            ]
            status = OllamaStatus(True, version, models, loaded)
        except (httpx.HTTPError, KeyError, ValueError, TypeError):
            status = OllamaStatus(False)
        self._status, self._status_at = status, time.monotonic()
        return status

    def choose_models(self, primary: str, fallback: str) -> list[str]:
        """Installed models to try, best first. Raises a helpful error if there are none."""
        status = self.status(fresh=True)
        if not status.reachable:
            raise AIUnavailable(START_HINT)
        usable = [m for m in dict.fromkeys((primary, fallback)) if status.has(m)]
        if not usable:
            raise AIUnavailable(
                f"Neither {primary} nor {fallback} is installed. Run “ollama pull {primary}” in a terminal.",
                code="model_missing",
            )
        return usable

    @contextmanager
    def _turn(self) -> Iterator[None]:
        if not self._busy.acquire(timeout=self._timeout):
            raise ModelError("The local model stayed busy for too long.")
        try:
            yield
        finally:
            self._busy.release()

    def _unload_other(self, model: str) -> None:
        """Free the previous model first, so two never share 4 GB of video memory."""
        previous, self._last_model = self._last_model, model
        if previous and previous != model:
            try:
                self._http.post("/api/generate", json={"model": previous, "keep_alive": 0}, timeout=20)
            except httpx.HTTPError:
                log.info("Could not unload %s", previous)

    def stream_json(
        self, model: str, messages: list[dict], schema: dict, max_tokens: int, temperature: float = 0.2
    ) -> Iterator[str]:
        """Yield the JSON text as it is generated. The schema constrains what can be produced."""
        body = {
            "model": model, "messages": messages, "format": schema, "stream": True,
            "think": False, "keep_alive": "5m",
            "options": {
                "num_ctx": self._context, "num_predict": max_tokens, "temperature": temperature,
                "repeat_penalty": 1.1,
            },
        }
        with self._turn():
            deadline = time.monotonic() + self._timeout
            self._unload_other(model)
            try:
                with self._http.stream("POST", "/api/chat", json=body) as response:
                    if response.status_code != 200:
                        detail = response.read().decode(errors="replace")[:300]
                        raise ModelError(f"Ollama could not run {model}: {detail}")
                    for line in response.iter_lines():
                        if time.monotonic() > deadline:
                            raise ModelError(f"{model} took longer than {self._timeout:.0f} seconds.")
                        if not line:
                            continue
                        part = json.loads(line)
                        if part.get("error"):
                            raise ModelError(f"Ollama could not run {model}: {part['error']}")
                        if text := (part.get("message") or {}).get("content"):
                            yield text
                        if part.get("done") and part.get("done_reason") == "length":
                            raise ModelError(f"{model} ran out of space before finishing.")
            except httpx.ConnectError as exc:
                raise AIUnavailable(START_HINT) from exc
            except httpx.TimeoutException as exc:
                raise ModelError(f"{model} took too long to respond.") from exc
            except (httpx.HTTPError, ValueError) as exc:
                raise ModelError(f"The connection to {model} was interrupted.") from exc

    def generate_json(self, model: str, messages: list[dict], schema: dict, max_tokens: int) -> str:
        return "".join(self.stream_json(model, messages, schema, max_tokens))
