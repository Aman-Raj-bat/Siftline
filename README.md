# Siftline

**A reading list that sorts itself.**

Siftline collects new articles, research papers, code projects and discussions from places you choose. An AI model on your own computer reads them, sums each one up, and puts the few closest to your interests first.

It is free, needs no account, and uses no cloud AI.

![The Overview page, with the best match first](screenshots/overview.png)

*All screenshots show demo mode, where every item is an invented sample.*

## Contents

1. [The problem](#the-problem)
2. [How Siftline solves it](#how-siftline-solves-it)
3. [Who it is for](#who-it-is-for)
4. [A tour of the app](#a-tour-of-the-app)
5. [Get started](#get-started)
6. [Your first ten minutes](#your-first-ten-minutes)
7. [Questions and answers](#questions-and-answers)
8. [How it works inside](#how-it-works-inside)
9. [AI models and speed](#ai-models-and-speed)
10. [Configuration](#configuration)
11. [Known limitations](#known-limitations)
12. [Roadmap](#roadmap)
13. [Documentation and tests](#documentation-and-tests)
14. [License](#license)

## The problem

Keeping up with a subject means checking many places: blogs, GitHub, Hacker News, arXiv. Each has more new things every day than anyone can read, and most of them are not for you.

The usual answers each leave something out:

- **Opening every site yourself** takes time, and you still miss things.
- **A feed reader** puts everything in one place, but in order of date. You still have to read it all to find the good parts.
- **A social feed** chooses for you, but you cannot see why, and you did not pick the rules.
- **A cloud AI service** can sum things up, but it needs an account, often a payment, and your questions leave your computer.

## How Siftline solves it

| The problem | What Siftline does |
|---|---|
| Too many places to check | Collects from all your sources on a schedule, into one library |
| The same story turns up twice | Recognises an address or text it already has, and stores it once |
| Too much to read | Writes a short summary of each item it analyses |
| Hard to tell what matters to you | Scores items from 0 to 100 against interests you write yourself |
| You remember reading something, but not where | Searches titles, text, summaries and keywords, with matches highlighted |
| AI answers you cannot check | Links each fact to the item it came from, and drops facts without a source |
| Privacy and cost | Runs the AI on your computer. No account, no API key, no subscription |

In four steps:

1. **It collects.** Siftline checks your sources and keeps what is new.
2. **It reads.** The local AI sums up each item and scores it against your interests.
3. **You choose.** The best matches come first. Save them, add a note, or open the original.
4. **You ask.** Put a question to everything collected, and get an answer with its sources.

## Who it is for

- **Developers** who want to notice useful new projects without watching GitHub all day
- **Students and researchers** who follow new papers in a field
- **Writers and curious readers** who follow many blogs and want the best of them first
- **Anyone who prefers** to keep their reading, notes and questions on their own computer

## A tour of the app

### Overview: what is worth reading

The best match of the last day, week or month is on the bright card, with its summary and score. Beside it, the sieve shows one square for each collected item: not read yet, read, and closest to your interests. The colour tells you what kind of thing it is.

### What is Siftline: the explanation, in the app

New users can find out what the app does without leaving it. The numbers and the example come from their own library.

![The What is Siftline page](screenshots/about.png)

### Research Assistant: ask your library

Ask a question in plain words. Every fact has a number that links to its source, and the AI's own interpretation is kept apart from the facts.

![An answer with numbered sources](screenshots/research.png)

### Item page: one item in full

The summary, key takeaways, topics and the original text, with space for your own note.

![An item with its AI summary](screenshots/item.png)

### And the rest

| Page | What it is for |
|---|---|
| **Discover** | Browse everything, filtered by source, topic, kind or date |
| **[Search](screenshots/search.png)** | Find words or exact phrases, and leave words out. Press Ctrl+K anywhere |
| **[Trends](screenshots/trends.png)** | See which topics, keywords and sources are busy. Real counts, no predictions |
| **Saved Items** | Keep items with your notes, and export them as JSON |
| **[Sources](screenshots/sources.png)** | Add, test, edit, pause or delete the places Siftline collects from |
| **Settings** | Change your interests, the AI model and the schedule |

It also works on a [phone-sized screen](screenshots/mobile.png).

## Get started

Siftline is tested on Windows 11. For macOS, Linux and Docker, see [the setup guide](docs/setup.md). Those have not been tested yet.

**1. Install these first**

- [Python 3.11 or newer](https://www.python.org/downloads/). Tick **Add python.exe to PATH** during installation.
- [Node.js 20.9 or newer](https://nodejs.org/)
- [Git](https://git-scm.com/downloads), to download the project
- [Ollama](https://ollama.com/download), for the AI features. Siftline also works without it.

**2. Download Siftline**

```powershell
git clone https://github.com/Aman-Raj-bat/Siftline.git
```
```powershell
cd Siftline
```

**3. Set it up.** This also downloads the two AI models, about 4 GB. Leave out `-PullModels` to skip them.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -PullModels
```

**4. Start it**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

Siftline opens at <http://localhost:3000>. Press Ctrl+C in the terminal to stop it.

**Only want to look around?** Demo mode fills a separate database with invented samples:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -Demo
```

If something goes wrong, the [troubleshooting table](docs/setup.md#troubleshooting) covers the common problems.

## Your first ten minutes

1. **Say what you care about.** Open **Settings** and write your interests, for example `machine learning, climate, web design`.
2. **Check your sources.** Siftline starts with eight, mostly about technology. On **Sources**, remove what you do not want and add a blog or site you like.
3. **Press Collect now** on **Overview**. The first items appear within a minute or so.
4. **Let the AI read.** In **Settings**, press **Analyse 10 newest**, or turn on automatic analysis.
5. **Go back to Overview.** The best match is at the top.

## Questions and answers

<details>
<summary><b>Does anything leave my computer?</b></summary>

Siftline goes online to fetch from your sources, and Ollama goes online to download a model. Your interests, notes, saved items and questions stay in a file on your computer.
</details>

<details>
<summary><b>What does it cost?</b></summary>

Nothing. The sources are public and the AI models are free to run.
</details>

<details>
<summary><b>Do I need a powerful computer?</b></summary>

No, but AI speed depends on it. It was built on a laptop with 16 GB of memory and a 4 GB graphics card. On a slower computer, choose the smaller model in Settings.
</details>

<details>
<summary><b>Does it work without the AI?</b></summary>

Yes. Collecting, searching, saving and trends all work. You go without summaries, scores and written answers, and the Research Assistant lists matching items instead.
</details>

<details>
<summary><b>Can the AI be wrong?</b></summary>

Yes. The models are small and can misread an article. Everything the AI writes is labelled, and the original is always one click away.
</details>

<details>
<summary><b>Does it search the whole internet?</b></summary>

No. It knows only what your sources have published and Siftline has collected.
</details>

## How it works inside

```mermaid
flowchart LR
  subgraph Internet
    S[RSS, GitHub, Hacker News, arXiv]
  end
  subgraph Your computer
    C[Collectors] --> N[Clean up and remove duplicates] --> D[(SQLite library)]
    D <--> A[Analysis queue] <--> O[Ollama, the local AI]
    D --> API[FastAPI] --> W[Next.js interface]
    API <--> O
    J[Scheduler] --> C
    J --> A
  end
  S --> C
```

- **Collectors** fetch from each kind of source, with retries, rate limits and checks that an address is safe to open.
- **The library** is a single SQLite file with full-text search.
- **The analysis queue** gives the AI one item at a time. A reply that does not fit the expected format is never stored.
- **The Research Assistant** finds matching items first, then lets the AI write only from those. Figures that are missing from the cited text are flagged.

| Part | Built with |
|---|---|
| Interface | Next.js, React, TypeScript, Tailwind CSS, [Astryx](https://astryx.atmeta.com), Recharts |
| Backend | Python, FastAPI, SQLAlchemy, Pydantic, APScheduler |
| Storage and search | SQLite with FTS5 |
| AI | [Ollama](https://ollama.com) with Qwen3 models |

[docs/architecture.md](docs/architecture.md) explains the design decisions and the security.

## AI models and speed

Measured on a Ryzen 7 5800H laptop with 16 GB of memory and an RTX 3050 (4 GB), using `scripts/benchmark_ollama.py`:

| Model | Role | Memory | On the GPU | Short summary | Output speed |
|---|---|---|---|---|---|
| `qwen3:4b` | Main | 3.5 GB | 66% | 11.1 s | 15.7 tokens/s |
| `qwen3:1.7b` | Fallback | 1.7 GB | 100% | 1.6 s | 93.1 tokens/s |

Any other model installed in Ollama can be chosen in Settings.

## Configuration

Nothing needs configuring. Interests, models and schedules are changed in the app. For the rest, copy [.env.example](.env.example) to `.env`; the file describes each option. The common ones:

| Variable | Default | Purpose |
|---|---|---|
| `SIFTLINE_OLLAMA_URL` | `http://127.0.0.1:11434` | Address of Ollama |
| `SIFTLINE_GITHUB_TOKEN` | none | Optional, raises GitHub's rate limit |
| `SIFTLINE_DATA_DIR` | `backend/data` | Where the database and logs live |
| `SIFTLINE_ALLOW_PRIVATE_FEEDS` | `false` | Allow feeds on your own network |

## Known limitations

- **No login.** Siftline is for one person on one computer, and should not be put on a network directly. To show it to someone, run `node scripts/share.mjs` while it is running (needs `cloudflared`). It prints a temporary link with a secret key. Visitors can read everything in the library and ask questions, but not change anything.
- **Some items are only a headline.** Siftline stores the text a source publishes and does not copy full pages. Very short items are not summarised.
- **A citation is not proof of understanding.** It shows which source was used. Check important claims against the original.
- **Trends need history.** Comparisons with an earlier period stay hidden until a full one has been collected.
- **English works best.** Topic rules and keywords are written for English.
- **Docker is untested.** The images have not been built and run yet.

## Roadmap

- Search by meaning as well as by words, with local embeddings
- More collectors, such as Reddit, YouTube transcripts and newsletters
- A scheduled digest of the best new items
- Import and export of feed lists (OPML)

## Documentation and tests

- [Setup](docs/setup.md): manual installation, Docker, troubleshooting
- [Architecture](docs/architecture.md): components, data model, AI safeguards, security
- [API](docs/api.md): the endpoints. Interactive docs are at <http://127.0.0.1:8000/docs> while Siftline runs
- [Development](docs/development.md): project layout, conventions, adding a collector
- [Design](DESIGN.md): the rules the interface follows

After setup, run the tests from the project folder. They never use the network or a real model.

```powershell
cd backend; .venv\Scripts\python -m pytest
```
```powershell
cd frontend; npm test
```

## License

Siftline is open source under the [Apache License 2.0](LICENSE). You may use, change and share it, also commercially, as long as you keep the licence and copyright notices and say which files you changed. It comes without a warranty, and does not give permission to use the Siftline name as your own.

Work by others is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Collected content belongs to its publishers.
