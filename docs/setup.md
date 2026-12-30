# Setup

## Windows, with the scripts

1. Install [Python 3.11+](https://www.python.org/downloads/) (tick **Add python.exe to PATH**) and [Node.js 20.9+](https://nodejs.org/).
2. For AI features, install [Ollama](https://ollama.com/download) and open it once.
3. In the project folder, run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -PullModels
```

Leave out `-PullModels` to skip the 4 GB model download. Then start Siftline:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

| Option | Effect |
|---|---|
| `-Demo` | Uses a separate database of invented items. Collection is off. |
| `-Dev` | Runs both servers with automatic reload |
| `-NoBrowser` | Does not open the browser |

## Manual setup

Backend, from the project folder:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Frontend, in a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

On macOS and Linux use `.venv/bin/python`. Those systems have not been tested.

The database is created and upgraded automatically when the backend starts.

## Docker (optional, untested)

The compose file passes validation, but the images have not been built and run yet. Ollama stays on the host so that it can use the GPU.

```powershell
docker compose up --build
```

On Linux, Ollama must also listen beyond localhost for the container to reach it (`OLLAMA_HOST=0.0.0.0`), so limit access to it with a firewall.

## Your data

Everything is in `backend/data`. To back up, stop Siftline and copy the folder. To start over, stop Siftline and delete it. Demo data is in `siftline-demo.db` in the same folder.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Port 8000 is already in use" | Another copy is probably running. Close its terminal window. |
| "AI offline" in the sidebar | Open Ollama from the Start menu. Siftline notices by itself. |
| "AI model missing" | Run `ollama pull qwen3:4b`, or choose an installed model in Settings. |
| `ollama` is not recognised | Open a new terminal after installing Ollama. |
| Analysis is slow | Make `qwen3:1.7b` the main model, or reduce the batch size, in Settings. |
| The computer runs short of memory | The main model needs about 3.5 GB. Use `qwen3:1.7b`, or turn off automatic analysis. |
| A source shows an error | The message on the Sources page gives the reason. The next scheduled run tries again. |
| GitHub rate limit | Wait a few minutes, or set `SIFTLINE_GITHUB_TOKEN` in `.env`. |
| A feed on your own network is refused | This is deliberate. Set `SIFTLINE_ALLOW_PRIVATE_FEEDS=true` if you trust it. |

Logs are in `backend/data/logs`.
