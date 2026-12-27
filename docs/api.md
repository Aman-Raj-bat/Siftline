# API

The base address is `http://127.0.0.1:8000/api`. Interactive documentation with every field is at <http://127.0.0.1:8000/docs>.

Errors always look like this:

```json
{ "error": { "code": "not_found", "message": "That item no longer exists.", "details": null } }
```

Lists return `items`, `total`, `page` and `page_size`. The **item filters** below are `source_id`, `source_type`, `topic`, `content_type`, `date_from`, `date_to`, `saved` and `analysed`.

## Content

| Method and path | Purpose |
|---|---|
| `GET /content` | List items. Item filters, `sort` (`newest`, `relevance`, `collected`), `page`, `page_size` |
| `GET /content/{id}` | One item with text, summary and related items |
| `PUT /content/{id}/note` | Set your note. An empty `body` removes it. |
| `GET /search?q=` | Full-text search. Item filters, `sort` (`relevance`, `newest`). Supports `"exact phrases"` and `-excluded` words. |
| `GET /topics` | Topics with item counts |
| `GET /saved?q=` | Saved items. `q` also searches your notes. |
| `PUT /saved/{id}`, `DELETE /saved/{id}` | Save, or remove from saved |
| `GET /saved/export` | Download saved items and notes as JSON |

## Sources and collection

| Method and path | Purpose |
|---|---|
| `GET /sources`, `POST /sources` | List, or add |
| `PATCH /sources/{id}`, `DELETE /sources/{id}` | Edit, or delete. `?delete_items=true` also removes its items, except saved and noted ones. |
| `POST /sources/check-feed` | Test a feed address without saving it |
| `POST /sources/{id}/collect` | Collect one source now |
| `POST /collection/run` | Collect every enabled source now |
| `GET /collection/jobs` | Run history. Filters: `source_id`, `status` |

The `config` of a source depends on its `type`:

| Type | Config |
|---|---|
| `rss` | `limit` |
| `github` | `window_days`, `min_stars`, `language`, `topic`, `limit` |
| `hackernews` | `list` (`top`, `new`, `best`), `limit` |
| `arxiv` | `categories` (a list), `limit` |

## Research

| Method and path | Purpose |
|---|---|
| `GET /research/sessions`, `POST /research/sessions` | List, or start a conversation |
| `GET`, `PATCH`, `DELETE /research/sessions/{id}` | Read, rename or delete |
| `POST /research/sessions/{id}/messages` | Ask `{"question": "..."}` |

The answer is streamed with one JSON object per line. The `type` is `question`, `sources`, `status`, `partial` (repeated), then `answer` or `error`.

## Trends and overview

| Method and path | Purpose |
|---|---|
| `GET /dashboard?days=7` | Everything on the Overview page, including counts per kind of item (`kinds`) |
| `GET /trends?days=30` | Measured activity. Item filters. |
| `POST /trends/interpretation` | The local model's description of those numbers |

## AI, settings and system

| Method and path | Purpose |
|---|---|
| `GET /ai/status` | Ollama state, models and queue |
| `POST /ai/analyse/{id}` | Analyse one item |
| `POST /ai/queue`, `DELETE /ai/queue` | Queue the newest items, or stop after the current one |
| `POST /ai/test` | Check that the model answers |
| `GET /settings`, `PATCH /settings` | Read, or change any subset |
| `GET /system/health`, `/system/status`, `/system/notifications` | Health, status and recent events |
| `POST /system/data/cleanup` | Delete items older than `older_than_days` |
| `POST /system/data/rebuild-index` | Rebuild the search index |
