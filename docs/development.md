# Development

Start both servers with automatic reload:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -Dev
```

## Checks

| Where | Command | Checks |
|---|---|---|
| `backend` | `.venv\Scripts\python -m pytest` | Database, connectors, duplicates, search, API, AI and citation validation, trends, scheduler |
| `frontend` | `npm test` | Navigation, search, loading and error states, research, sources |
| `frontend` | `npm run typecheck`, `npm run lint`, `npm run build` | Types, style, production build |

Backend tests use a temporary database, a fake web and a fake Ollama, and fail if anything tries to reach the network.

To measure a model on your own computer:

```powershell
python scripts\benchmark_ollama.py qwen3:4b qwen3:1.7b
```

## Frontend layout

| Folder | Contents |
|---|---|
| `app` | Routes. Each page only sets its title and renders a view. |
| `components/views` | One file per page |
| `components` | Shared pieces: item cards, filters, charts, states |
| `components/sift-figure.tsx` | The sieve picture on the Overview, drawn from the pipeline counts, and the ten-square relevance score |
| `theme` | Siftline's theme for the Astryx components. Edit `siftline.ts`, then run `npm run theme`. The other files are generated |
| `hooks/use-siftline.ts` | Every API query and mutation |
| `types/api.ts` | API types. Keep in step with `backend/app/schemas`. |

Filters live in the address bar, so views can be bookmarked and the Back button works.

## Adding a collector

1. Create `backend/app/connectors/<name>.py` with a config model and a connector that returns `NormalisedItem`s. `hackernews.py` is a good example.
2. Use the `Fetcher` it is given for all requests. It enforces the safety checks, limits and retries.
3. Register it in `connectors/__init__.py`, and add its type to the models and schemas.
4. Add its fields to `frontend/components/source-dialog.tsx`, and its label and icon.
5. Test it with a saved response, including a broken one.

## Changing the database

Edit the models, then create and review a migration. It runs at the next start.

```powershell
cd backend; .venv\Scripts\python -m alembic revision --autogenerate -m "describe the change"
```
