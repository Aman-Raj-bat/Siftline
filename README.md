# Siftline

**The Internet, distilled into insight.**

Siftline collects articles, repositories, discussions and research papers from sources you choose, stores them on your own computer, and helps you search, summarise and question them. The AI runs locally through [Ollama](https://ollama.com): no cloud AI, no API keys, no subscription.

![Overview page](screenshots/overview.png)

## What is this?

A reading list that sorts itself. If you follow more blogs, papers and projects than you can read, Siftline does the first pass for you:

1. **It collects.** Siftline checks the sources you picked on a schedule and keeps what is new.
2. **It reads.** An AI model on your computer sums up each item and scores it from 0 to 100 against your interests.
3. **You choose.** The best matches come first. Save them, add a note, or open the original.
4. **You ask.** Put a question to everything collected, and get an answer that links each fact to its source.

The same explanation, with your own numbers in it, is in the app under **What is Siftline**.

![What is Siftline](screenshots/about.png)

| Research with citations | Trends |
|---|---|
| ![Research assistant](screenshots/research.png) | ![Trends](screenshots/trends.png) |
| **Search** | **Item detail** |
| ![Search](screenshots/search.png) | ![Item](screenshots/item.png) |

The screenshots show demo mode, where every item is an invented sample.

## Features

- **Four collectors:** RSS and Atom feeds, GitHub repositories, Hacker News, and arXiv. They run on a schedule or on demand, with retries, rate limits and duplicate detection.
- **Search:** SQLite FTS5 across titles, text, keywords and AI summaries, with highlighting, exact phrases, excluded words and filters.
- **AI analysis:** short and detailed summaries, takeaways, topics, keywords, entities and a relevance score. Every result is checked against a schema before it is stored.
- **Research assistant:** answers only from your library. Each fact cites its source, facts without a valid source are dropped, and figures missing from the cited text are flagged.
- **Trends:** topic activity, keywords and source activity, compared with the period before once that period was collected in full. These are counts, kept separate from the optional AI interpretation.
- **Saved items** with personal notes and JSON export.
- **Source management:** add, edit, test, disable, delete, collect now, and view history.
- **Works without AI:** if Ollama is off, collection, search, trends and saved items carry on, and the assistant lists matching sources instead of writing an answer.

## Quick start (Windows)

You need [Python 3.11+](https://www.python.org/downloads/), [Node.js 20.9+](https://nodejs.org/) and, for the AI features, [Ollama](https://ollama.com/download).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```
```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

Siftline opens at <http://localhost:3000>. Press **Collect now** to fill the library. Press Ctrl+C in the terminal to stop.

To look around first with sample data in a separate database:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -Demo
```

### AI models

```powershell
ollama pull qwen3:4b
```
```powershell
ollama pull qwen3:1.7b
```

`setup.ps1 -PullModels` does the same. Other installed models can be chosen in Settings.

Measured on a Ryzen 7 5800H laptop with 16 GB of RAM and an RTX 3050 (4 GB), using `scripts/benchmark_ollama.py`:

| Model | Role | Memory | On the GPU | Short summary, warm | Output speed |
|---|---|---|---|---|---|
| `qwen3:4b` | Main | 3.5 GB | 66% | 11.1 s | 15.7 tokens/s |
| `qwen3:1.7b` | Fallback | 1.7 GB | 100% | 1.6 s | 93.1 tokens/s |

Manual setup, Docker and troubleshooting are in [docs/setup.md](docs/setup.md).

## How it works

```mermaid
flowchart LR
  subgraph Internet
    S[RSS, GitHub, Hacker News, arXiv]
  end
  subgraph Your computer
    C[Collectors] --> N[Normalise and remove duplicates] --> D[(SQLite + FTS5)]
    D <--> A[Analysis queue] <--> O[Ollama]
    D --> API[FastAPI] --> W[Next.js interface]
    API <--> O
    J[Scheduler] --> C
    J --> A
  end
  S --> C
```

**Stack:** Next.js, React, TypeScript, Tailwind CSS, [Astryx](https://astryx.atmeta.com), Recharts; FastAPI, SQLAlchemy, Pydantic, APScheduler; SQLite; Ollama. [docs/architecture.md](docs/architecture.md) explains the design decisions.

## Configuration

Nothing needs configuring. To change a default, copy [.env.example](.env.example) to `.env`; the file describes each option. The common ones:

| Variable | Default | Purpose |
|---|---|---|
| `SIFTLINE_OLLAMA_URL` | `http://127.0.0.1:11434` | Address of Ollama |
| `SIFTLINE_GITHUB_TOKEN` | none | Optional, raises GitHub's rate limit |
| `SIFTLINE_DATA_DIR` | `backend/data` | Where the database and logs live |
| `SIFTLINE_ALLOW_PRIVATE_FEEDS` | `false` | Allow feeds on your own network |

Models, intervals and batch sizes are changed in the app.

## Documentation

- [Setup](docs/setup.md): manual installation, Docker, troubleshooting
- [Architecture](docs/architecture.md): components, data model, AI safeguards, security
- [API](docs/api.md): endpoints. Interactive docs are at <http://127.0.0.1:8000/docs>
- [Development](docs/development.md): tests, conventions, adding a collector

## Testing

```powershell
cd backend; .venv\Scripts\python -m pytest
```
```powershell
cd frontend; npm test
```

Tests never use the network or a real model.

## Known limitations

- **No login.** Siftline is for one person on one computer. It listens only on `127.0.0.1` and should not be exposed to a network directly. To show it to someone, run `node scripts/share.mjs` while it is running (needs `cloudflared`): it prints a temporary link with a secret key, through which visitors can browse and ask questions but not change anything.
- **Feeds give what they give.** Siftline stores the text a source publishes and does not scrape full pages, so some items are only a headline. Those are not summarised.
- **Small models make mistakes.** A citation proves which source was used, not that the wording is perfect. Check important claims against the original.
- **Trends need history.** Comparisons with an earlier period stay hidden until a full one has been collected. The chart marks the day collecting began.
- **English first.** Topic rules and keyword extraction are written for English.
- **The Docker images have not been built and tested yet.** The compose file has only been checked for validity.

## Roadmap

- Semantic search with local embeddings, next to keyword search
- More collectors, such as Reddit, YouTube transcripts and newsletters
- A scheduled digest of the most relevant new items
- Import and export of feed lists (OPML)

## License

[MIT](LICENSE). Components, fonts and design guidance: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Collected content belongs to its publishers.
