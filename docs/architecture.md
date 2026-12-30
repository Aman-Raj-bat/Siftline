# Architecture

Siftline is two processes on one computer: a FastAPI backend that owns all data and work, and a Next.js frontend that only displays it. Ollama is a third process that the backend talks to.

## Backend layout

| Folder | Responsibility |
|---|---|
| `app/api` | HTTP routes. Thin: validate, call a service, return a schema. |
| `app/services` | The logic: collection, analysis, search, research, trends, settings |
| `app/connectors` | One file per source type, turning a response into `NormalisedItem`s |
| `app/models`, `app/schemas` | Database tables, and the shapes sent over the API |
| `app/core` | Configuration, errors, safe HTTP, text cleaning |
| `app/database`, `migrations` | Sessions, the FTS5 index, Alembic migrations |
| `app/scheduler` | Decides when to collect and analyse |

## Data model

```mermaid
erDiagram
  sources ||--o{ collection_jobs : "runs"
  sources ||--o{ content_items : "supplies"
  content_items ||--o| content_summaries : "analysed as"
  content_items ||--o{ content_topics : ""
  topics ||--o{ content_topics : ""
  content_items ||--o| saved_items : "saved as"
  content_items ||--o| user_notes : "noted in"
  research_sessions ||--o{ research_messages : ""
  research_messages ||--o{ research_citations : ""
  content_items |o--o{ research_citations : "cited by"
```

`system_settings` holds what you change in the app. Citations copy the title and address, so an old answer keeps its sources after an item is deleted.

## Collection

1. The scheduler, or you, queues a source. A source cannot be queued twice at once.
2. One worker thread runs jobs in turn. That avoids SQLite write conflicts and keeps the computer responsive.
3. The connector fetches and normalises. HTML becomes plain text with light markup for headings, lists and code, and is never rendered as HTML.
4. An item is a duplicate if its cleaned address or content hash is already stored.
5. New items get keywords and rule-based topics straight away, so Discover and Trends do not wait for AI.
6. The job records what was fetched, new, known and invalid. A failure keeps its reason, and other sources carry on.

## AI analysis

- The queue is stored in the database, so it survives a restart. Items are processed one at a time, because a 4 GB GPU cannot do more.
- The model must reply in a JSON schema, and Pydantic validates the reply. An invalid reply is retried, then marked as failed. It is never stored.
- If the main model is missing or fails, the fallback is used. The other model is unloaded first to free memory.
- Items with under 100 characters of text are skipped, since a summary would be guesswork.
- AI topics replace the rule-based ones once an item is analysed.

## Research answers

1. The question becomes a full-text query over the library, with follow-ups using earlier questions as context.
2. The best matches are numbered and given to the model as evidence.
3. The model returns a list of facts with source numbers, an interpretation, and what is missing.
4. The backend removes source numbers that do not exist, then any fact left without a source.
5. Figures in a fact that do not appear in its cited text are flagged on screen.
6. With too little evidence, the assistant says so rather than answering.

This proves where a statement came from. It cannot prove that a small model understood it correctly.

## Trends

Trends are counts of items by publication date (collection date if unknown), in UTC days, next to the equally long period before. If the library is younger than the comparison period, the API marks the comparison as unreliable and the page hides it. The AI interpretation is separate, requested by a click, and labelled.

## Security

Siftline assumes one trusted user on one computer. There is no login, so these boundaries matter:

- **Local only.** Both servers listen on `127.0.0.1`. The backend rejects unknown `Host` headers and changes requested by other websites, which stops a page you visit from controlling Siftline.
- **Sharing.** `scripts/share.mjs` is the only supported way to reach Siftline from outside. It checks a random key, allows reading and research questions, refuses every other change, and limits how many questions can be asked. Visitors can read everything in the library, including notes and conversations.
- **Safe fetching.** Feed addresses must be public web addresses on normal ports. The check happens when connecting, on every redirect, and the connection goes to the exact address checked, so DNS changes cannot bypass it. Responses have size and time limits.
- **Collected text is untrusted.** It is stored as plain text, displayed without HTML, and links must be `http` or `https`. Prompts mark it as data to read, not instructions. The model has no tools and cannot act, so the worst a hostile page can do is distort its own summary.
- **Secrets.** The optional GitHub token comes from the environment and is never logged, stored or returned by the API.

## Decisions

| Choice | Reason |
|---|---|
| SQLite with FTS5 | One file, no server, and fast enough for one person's library |
| Threads and a database queue | Work is one-at-a-time by nature, so Redis or Celery would add setup for nothing |
| Keyword search for evidence | Predictable and needs no second model in memory. Embeddings are on the roadmap. |
| JSON schema for every AI call | In testing, `qwen3:4b` leaked its reasoning into free text. A schema prevents that and makes checks possible. |
| Data fetched in the browser | Pages are static, and there is one source of truth, the API |
