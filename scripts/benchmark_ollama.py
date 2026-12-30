"""Measure how a local model performs on this computer. Standard library only.

    python scripts/benchmark_ollama.py qwen3:4b qwen3:1.7b
"""

import json
import sys
import time
import urllib.request

URL = "http://127.0.0.1:11434"
TEXT = (
    "SQLite 3.50 adds a new query planner heuristic that reorders joins using sampled statistics. "
    "The maintainers report that star-schema queries run up to three times faster, while small "
    "queries are unchanged. The release also fixes a corruption bug that could occur when a WAL "
    "file was truncated during recovery, and adds JSON path wildcards. Developers embedding SQLite "
    "are advised to run ANALYZE after upgrading, because old statistics are ignored. "
)
SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "takeaways": {"type": "array", "items": {"type": "string"}, "maxItems": 4},
        "relevance_score": {"type": "integer"},
    },
    "required": ["summary", "takeaways", "relevance_score"],
}


def call(path: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body else None
    request = urllib.request.Request(URL + path, data, {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=240) as response:
        return json.load(response)


for model in sys.argv[1:] or ["qwen3:4b", "qwen3:1.7b"]:
    for label in ("cold", "warm"):
        start = time.time()
        reply = call("/api/chat", {
            "model": model, "stream": False, "think": False, "format": SCHEMA, "keep_alive": "1m",
            "options": {"num_ctx": 4096, "num_predict": 600, "temperature": 0.2},
            "messages": [
                {"role": "system", "content": "Summarise the article as JSON."},
                {"role": "user", "content": f"{label}. {TEXT * 3}"},
            ],
        })
        wall = time.time() - start
        text = reply["message"]["content"]
        try:
            json.loads(text)
            valid = "valid JSON"
        except ValueError:
            valid = "INVALID JSON"
        print(
            f"{model:16} {label:5} {wall:6.1f}s total  load {reply['load_duration'] / 1e9:5.1f}s  "
            f"prompt {reply['prompt_eval_count'] / max(reply['prompt_eval_duration'] / 1e9, 1e-9):6.0f} tok/s  "
            f"output {reply['eval_count'] / (reply['eval_duration'] / 1e9):5.1f} tok/s "
            f"({reply['eval_count']} tokens, {valid})"
        )
    for running in call("/api/ps")["models"]:
        share = running["size_vram"] / running["size"] * 100
        print(f"{running['name']:16} uses {running['size'] / 1e9:.1f} GB, {share:.0f}% on the GPU")
    print(f"  sample: {text[:300]}")
