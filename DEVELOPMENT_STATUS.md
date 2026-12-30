# Development status

Last updated: 31 December 2026, version 1.0.0

## Completed

- **Backend:** database and migrations, four collectors, duplicate detection, scheduler, AI analysis, search, research assistant, trends, saved items, settings, API
- **Frontend:** Overview, Discover, item detail, Search, Research Assistant, Trends, Saved Items, Sources, Settings, What is Siftline, command menu, notifications, mobile layout. Rebuilt on Astryx on 30 December 2026 to the rules in DESIGN.md
- **Release:** setup and start scripts, demo mode, Docker files, documentation, screenshots, Apache 2.0 licence

## Current state

Checked on Windows 11 with Python 3.14, Node.js 22.18 and Ollama 0.40.25:

| Check | Result |
|---|---|
| Backend tests | 169 passed |
| Frontend tests | 36 passed |
| Type-check, lint, production build | Clean |
| Setup script on a fresh clone | Worked, 78 seconds |
| First live collection from the 8 default sources | All succeeded, 307 items |
| Live analysis with `qwen3:4b`, and with the fallback `qwen3:1.7b` | Worked |
| Live research answers with citations, and trends interpretation | Worked |
| Every page at 375, 768, 1150 and 1536 px | No sideways scrolling, cut-off tables or overlapping text |
| Keyboard focus and text contrast (WCAG AA) on every page | Passed |
| Reduced motion | Nothing moves |
| A browser without View Transitions | Worked |
| Page opening to content, production build | 0.1 to 0.6 seconds |
| Ollama unreachable | Clear message, and the rest of the app keeps working |

## Not tested

- Building and running the Docker images. Only `docker compose config` was checked.
- macOS and Linux
- Collecting with a GitHub token
- Several weeks of continuous use, or a library of many thousands of items

## Known issues

- Backend tests print one deprecation warning, from Starlette's test client. It does not affect the app.
- Conversations can be renamed through the API but not yet in the interface.

## Next actions

1. Start Docker Desktop, run `docker compose up --build`, open <http://localhost:3000>, and check that Settings shows Ollama as ready. Then remove the "untested" notes in `README.md` and `docs/setup.md`.
2. Add renaming to the conversation list in `frontend/components/views/research.tsx`, using `PATCH /research/sessions/{id}`.
3. Choose an item from the roadmap in `README.md`.
