# cross-social-analytics

Open-source cross-platform social media analytics engine and dashboard for creators publishing short-form video across **TikTok**, **YouTube Shorts**, and **Instagram**.

Import raw CSV or weekly JSON exports through a 3-step **Import & Map** workflow (or explore the preloaded 100% synthetic `demo` dataset immediately), persist multi-week snapshots locally in **SQLite** (`./data/local/`, gitignored), compare cross-posted videos side by side, inspect longitudinal snapshot growth in **Evolution** without ever summing views across collections, track robust trends without viral skew, flag statistical outliers while shielding `< 48h` maturing videos, and confirm or reject cross-platform matches with persisted human decisions.

## Full-Stack Quickstart (Docker)

Run the entire stack (FastAPI + SQLite analytics engine and non-root Nginx React/Motion dashboard) with one command:

```bash
docker compose up --build -d --wait
```

Once both containers are healthy:

- **Analytics Dashboard:** `http://localhost:3000` (Nginx serves static assets and proxies `/api/*` and `/health` to the backend)
- **FastAPI Interactive OpenAPI Docs:** `http://localhost:8000/docs`
- **Backend Health Check:** `http://localhost:8000/health`

SQLite data is persisted locally under `./data/local/` (mounted into the backend container and excluded from Git via `.gitignore`).

Stop and remove the containers when finished (preserving `./data/local/`):

```bash
docker compose down
```

## What's New in v0.2

- **Local SQLite Persistence (`./data/local/`):** Imported datasets, multi-week video/page snapshots, confirmed `content_id` links, and rejected match pairs survive `docker compose restart` and container rebuilds.
- **3-Step Import & Map Flow:**
  1. **Select File & Target:** Drop a `.csv` or `.json` file (plus optional `pages_file` `.csv` and `default_collected_at`), choosing to create a **new dataset** or **append snapshots into an existing dataset**.
  2. **Map & Preview (`POST /api/v1/datasets/import/preview`):** Auto-detects format (CSV, flat/nested JSON, or Coletor de Métricas per-platform dict) and PT/EN column aliases; edit any source column dropdown (including `ignore`) to re-run preview live; inspect normalized sample rows (`null` shown as `—`), preserved `null_counts`, amber normalization `warnings`, and crimson `errors`. Files yielding `0` recognized rows are blocked before commit (and return HTTP `422` on commit without creating an empty dataset).
  3. **Commit (`POST /api/v1/datasets/import/commit`):** Upserts snapshots without losing previously populated non-null fields (`COALESCE`), reports `raw_rows_processed`, `snapshots_upserted`, `unique_videos`, `overlap_videos_updated`, and `pages_upserted`, and auto-selects the dataset.
- **Saved Datasets Manager:** Header dataset switcher backed by `GET /api/v1/datasets` showing unique video counts and snapshot depth, plus guarded deletion (`DELETE /api/v1/datasets/{id}`) behind an explicit confirmation dialog. The preloaded `demo` dataset is never deletable in the UI or API.
- **6th Dashboard Tab — Evolution (`GET /api/v1/datasets/{id}/snapshots/evolution`):** Longitudinal tracking for videos observed in `>= 2` snapshots, showing `prev_views → latest_views`, signed `delta_views`, `delta_days`, inline sparklines, and a per-video history chart with hollow amber rings marking `< 48h` `maturing` observations. Displays a clear empty state when `total_tracked_videos == 0` and never sums cumulative views across snapshots.
- **Persisted Assisted Matcher:** 1-click **Confirm** (`POST /match-confirmations`, auto-generating `CID-xxx` when `content_id` is omitted) and **Reject** actions with optimistic UI + automatic rollback on error, a **Decided links** panel (`GET /matches`) grouping confirmed links by `content_id` alongside rejected pairs, and immediate refresh of Cross-Platform and Overview views. Suggestions always keep the `Requires human confirmation — never auto-merged` guardrail.

## Key Capabilities (6 Dashboard Views)

1. **Overview** — Cross-platform KPI strip (`total_video_views`, mature `median_video_views`, `median_core_engagement_rate`, `median_shares_per_1k`, `median_followers_per_1k`, and `mature` vs. `maturing` split), per-platform breakdown cards, and structural null-rate transparency (`null` is always displayed as `—`, never `0`).
2. **Cross-Platform Comparison** — Groups cross-posted videos by `content_id` (`min_platforms` filter `1..3` + title/`content_id` search), normalizes views against each platform's mature median (`relative_views_vs_platform_median`), and visualizes 3s retention vs. completion rate on an auto-scaled axis preserving YouTube Shorts replay retention (`> 100%`).
3. **Robust Trends** — Interactive time series across `video`, `page`, `weekly`, and `daily` granularities plotting raw observations, trailing rolling medians (`window = 4`), and Theil-Sen slopes. Trend direction (`up` / `flat` / `down`) is guarded by `n >= 5` (displaying `Insufficient data (n < 5)` otherwise), and `< 48h` maturing points are flagged visually and excluded from cumulative `views` fits.
4. **Evolution** — Multi-snapshot longitudinal view growth for videos observed across `>= 2` collections (`delta_views`, `delta_days`, sparklines, and per-video curve with hollow amber `maturing` markers).
5. **Outliers & Maturing Watch** — Per-platform MAD Modified Z-score baselines and flagged outliers (`|M| >= 2.5`) on `log1p(views)` and `core_engagement_rate`, strictly evaluating mature videos (`>= 48h`) with `views >= 100`, alongside a dedicated excluded-maturing watch list.
6. **Insights & Matcher** — Evidence-backed insights (`platform_affinity`, `hook_vs_depth`, `top_conversion`) citing `sample_size_n` and expandable `evidence`, paired with the persisted human-in-the-loop cross-platform matcher and **Decided links** panel.

## Project Structure

```text
cross-social-analytics/
├── backend/
│   ├── Dockerfile                 # Multi-stage Python 3.12 + uv non-root container
│   ├── pyproject.toml             # FastAPI, Pydantic v2, pandas, numpy, scipy, ruff, pytest
│   ├── app/
│   │   ├── api/routes.py          # /api/v1/* endpoints (datasets, import, evolution, analytics, matcher)
│   │   ├── models/schemas.py      # Pydantic v2 import, evolution, matcher & analytics contracts
│   │   └── services/
│   │       ├── csv_parser.py      # Strict CSV parsing & derived metrics with null preservation
│   │       ├── ingestor.py        # Generic CSV/JSON/Coletor ingestor with PT/EN aliases & normalizers
│   │       ├── analytics.py       # Trends, MAD outliers, insights, assisted matcher
│   │       └── store.py           # SQLite store with multi-snapshot dedup & persisted matcher decisions
│   └── tests/
│       ├── fixtures/              # 100% synthetic 2-week Coletor fixtures (coletor_semana1/2.json)
│       └── test_*.py              # Unit, persistence, hardening & FastAPI integration tests
├── frontend/
│   ├── Dockerfile                 # Multi-stage Node 22 build -> non-root Nginx (:3000)
│   ├── nginx.conf                 # SPA fallback + /api/ and /health reverse proxy
│   ├── package.json               # Vite, React 19, TypeScript (strict), Tailwind, motion, Recharts, Vitest
│   └── src/
│       ├── api/                   # Typed v1/v0.2 API client and response types
│       ├── components/            # 6 dashboard views (incl. EvolutionView), 3-step Import & Map modal
│       ├── lib/format.ts          # Null-preserving formatters (—), signed deltas & canonical fields
│       └── test/                  # Vitest + Testing Library unit & component tests
├── data/
│   ├── demo/                      # 100% synthetic demo_pages.csv & demo_videos.csv
│   ├── templates/                 # Header-only pages_template.csv & videos_template.csv
│   └── local/                     # Gitignored local SQLite persistence volume (runtime only)
├── docs/
│   ├── import-guide.md            # v0.2 CSV/JSON/Coletor import, aliases, dedup & 422 guardrails
│   ├── csv-guide.md               # Canonical videos.csv and pages.csv schema reference
│   ├── api-contract.md            # Complete v1/v0.2 API contract & sample payloads
│   ├── architecture.md            # Local SQLite architecture & multi-tenant scale path
│   ├── product-decisions.md       # Key product & statistical ADRs (v0.1, v0.2, v0.2.1)
│   └── roadmap.md                 # v0.1 & v0.2 shipped (PRs #1–#6), v0.3 next
├── scripts/
│   └── generate_demo_data.py      # Deterministic synthetic demo & template generator (seed=42)
├── .github/workflows/ci.yml       # GitHub Actions CI (backend-ci + frontend-ci)
└── docker-compose.yml             # Full-stack Compose definition (backend :8000, frontend :3000)
```

## Local Development

### Backend (`uv` + Python 3.12)

```bash
cd backend
uv sync --group dev
uv run uvicorn app.main:app --reload --port 8000

# Lint & tests
uv run ruff check . ../scripts
uv run pytest -v
```

### Frontend (Node 22 + Vite + React 19)

```bash
cd frontend
npm ci
npm run dev   # http://localhost:3000 -> defaults to http://localhost:8000 in dev

# Typecheck, lint, tests & production build
npm run typecheck
npm run lint
npm run test
npm run build
```

### Regenerating Synthetic Demo Data & Templates

```bash
python3 scripts/generate_demo_data.py
```

## Documentation

- [Import & Mapping Guide (`docs/import-guide.md`)](docs/import-guide.md) — CSV, JSON, Coletor dict format, PT/EN aliases, multi-snapshot dedup & v0.2.1 rules
- [CSV Schema Reference (`docs/csv-guide.md`)](docs/csv-guide.md) — Canonical `videos.csv` and `pages.csv` columns
- [API Contract (`docs/api-contract.md`)](docs/api-contract.md) — Complete endpoints & payloads (including sections 3 and 11–13)
- [Architecture & Scale Path (`docs/architecture.md`)](docs/architecture.md)
- [Product & Statistical Decisions (`docs/product-decisions.md`)](docs/product-decisions.md)
- [Roadmap (`docs/roadmap.md`)](docs/roadmap.md)

## License

[MIT](LICENSE)
