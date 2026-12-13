# cross-social-analytics

Open-source cross-platform social media analytics engine and dashboard for **TikTok**, **YouTube Shorts**, and **Instagram**.

Upload CSV exports (or explore the built-in 100% synthetic demo dataset) to compare normalized cross-platform performance, track robust trends with rolling medians and Theil-Sen slopes, detect MAD-based outliers while shielding maturing (`< 48h`) videos, surface evidence-backed insights, and match unlinked cross-posted videos with human confirmation.

## Quickstart (Full-Stack Docker)

```bash
docker compose up --build -d --wait
# Dashboard UI (Nginx proxying /api -> backend:8000):
open http://localhost:3000
# Backend API directly:
curl http://localhost:8000/health
curl http://localhost:8000/api/v1/datasets/demo/overview
```

Interactive OpenAPI docs: `http://localhost:8000/docs`

Stop the stack:

```bash
docker compose down
```

## Local Development

**Backend (`uv`)**:

```bash
cd backend
uv sync --group dev
uv run uvicorn app.main:app --reload --port 8000
```

**Frontend (Vite + React 19 + Motion)**:

```bash
cd frontend
npm ci
npm run dev
# Opens http://localhost:3000 targeting VITE_API_BASE_URL (default http://localhost:8000)
```

Run linters, typechecks, and tests:

```bash
cd backend && uv run ruff check . ../scripts && uv run pytest -v
cd frontend && npm run typecheck && npm run lint && npm run test && npm run build
```

Regenerate the synthetic demo dataset and header-only CSV templates (fixed seed `42`):

```bash
python3 scripts/generate_demo_data.py
```

## Project Structure

```text
cross-social-analytics/
├── backend/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── app/
│   │   ├── api/routes.py          # /api/v1/* FastAPI endpoints
│   │   ├── models/schemas.py      # Pydantic v2 CSV & API response contracts
│   │   └── services/
│   │       ├── csv_parser.py      # Strict CSV parsing with explicit null semantics
│   │       ├── analytics.py       # Trends, MAD outliers, insights, assisted matcher
│   │       └── store.py           # Dataset store preloaded with synthetic demo
│   └── tests/                     # Unit & FastAPI integration tests
├── data/
│   ├── demo/                      # 100% synthetic demo_pages.csv & demo_videos.csv
│   └── templates/                 # Header-only pages_template.csv & videos_template.csv
├── docs/
│   ├── api-contract.md            # Complete v1 API contract & sample payloads
│   └── architecture.md            # MVP architecture & production scale path
├── scripts/
│   └── generate_demo_data.py      # Deterministic demo & template generator
└── docker-compose.yml
```

## Documentation

- [API Contract (`docs/api-contract.md`)](docs/api-contract.md)
- [Architecture & Scale Path (`docs/architecture.md`)](docs/architecture.md)

## License

[MIT](LICENSE)
