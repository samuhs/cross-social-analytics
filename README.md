# cross-social-analytics

Open-source cross-platform social media analytics engine and dashboard for creators publishing short-form video across **TikTok**, **YouTube Shorts**, and **Instagram**.

Bring standardized CSV exports (or explore the preloaded 100% synthetic demo dataset immediately) to normalize metrics across platforms, compare cross-posted videos side by side, track robust trends without viral skew, flag statistical outliers while shielding freshly posted `< 48h` videos, and match unlinked cross-posted videos with human confirmation.

## Full-Stack Quickstart (Docker)

Run the entire stack (FastAPI analytics engine + non-root Nginx React/Motion dashboard) with one command:

```bash
docker compose up --build -d --wait
```

Once both containers are healthy:

- **Motion Analytics Dashboard:** `http://localhost:3000` (Nginx serves static assets and proxies `/api/*` and `/health` to the backend)
- **FastAPI Interactive OpenAPI Docs:** `http://localhost:8000/docs`
- **Backend Health Check:** `http://localhost:8000/health`

Stop and remove the containers when finished:

```bash
docker compose down
```

## Key Capabilities (5 Dashboard Views)

1. **Overview** — Cross-platform KPI strip (`total_video_views`, mature `median_video_views`, `median_core_engagement_rate`, `median_shares_per_1k`, `median_followers_per_1k`, and `mature` vs. `maturing` split), per-platform breakdown cards, and a structural null-rate transparency indicator (`null` is always displayed as `—`, never `0`).
2. **Cross-Platform Comparison** — Groups cross-posted videos by `content_id` (`min_platforms` filter `1..3` + title/`content_id` search), normalizes views against each platform's mature median (`relative_views_vs_platform_median`), and visualizes 3s retention vs. completion rate on an auto-scaled axis that accurately preserves YouTube Shorts replay retention (`> 100%`).
3. **Robust Trends** — Interactive time series across `video`, `page`, `weekly`, and `daily` granularities plotting raw observations, trailing rolling medians (`window = 4`), and Theil-Sen slopes. Trend direction (`up` / `flat` / `down`) is guarded by `n >= 5` (displaying `Insufficient data (n < 5)` otherwise), and `< 48h` maturing points are flagged visually and excluded from cumulative `views` fits.
4. **Outliers & Maturing Watch** — Per-platform MAD Modified Z-score baselines and flagged outliers (`|M| >= 2.5`) on `log1p(views)` and `core_engagement_rate`, strictly evaluating mature videos (`>= 48h`) with `views >= 100`, with a dedicated section transparently displaying excluded maturing videos and low-view counts.
5. **Automatic Insights & Assisted Matcher** — Evidence-backed insights (`platform_affinity`, `hook_vs_depth`, `top_conversion`) always citing `sample_size_n` and expandable structured `evidence`, paired with a configurable cross-platform matcher for videos missing `content_id` (`requires_human_confirmation: true` — never auto-merged).

## Project Structure

```text
cross-social-analytics/
├── backend/
│   ├── Dockerfile                 # Multi-stage Python 3.12 + uv non-root container
│   ├── pyproject.toml             # FastAPI, Pydantic v2, pandas, numpy, scipy, ruff, pytest
│   ├── app/
│   │   ├── api/routes.py          # /api/v1/* endpoints (templates, upload, analytics, matcher)
│   │   ├── models/schemas.py      # Pydantic v2 CSV & API response contracts
│   │   └── services/
│   │       ├── csv_parser.py      # Strict CSV parsing with explicit null preservation
│   │       ├── analytics.py       # Trends, MAD outliers, insights, assisted matcher
│   │       └── store.py           # Dataset store preloaded with synthetic demo
│   └── tests/                     # Unit & FastAPI integration tests
├── frontend/
│   ├── Dockerfile                 # Multi-stage Node 22 build -> non-root Nginx (:3000)
│   ├── nginx.conf                 # SPA fallback + /api/ and /health reverse proxy
│   ├── package.json               # Vite, React 19, TypeScript (strict), Tailwind, motion, Recharts, Vitest
│   └── src/
│       ├── api/                   # Typed v1 API client and response types
│       ├── components/            # 5 Motion dashboard views, Upload modal, Platform badges
│       ├── lib/format.ts          # Null-preserving formatters (—) & metric lists
│       └── test/                  # Vitest + Testing Library unit & component tests
├── data/
│   ├── demo/                      # 100% synthetic demo_pages.csv & demo_videos.csv
│   └── templates/                 # Header-only pages_template.csv & videos_template.csv
├── docs/
│   ├── csv-guide.md               # Preparing & uploading videos.csv and pages.csv
│   ├── api-contract.md            # Complete v1 API contract & sample payloads
│   ├── architecture.md            # MVP architecture & production scale path
│   ├── product-decisions.md       # Key product & statistical ADRs for v0.1
│   └── roadmap.md                 # v0.1 shipped, v0.2 creator workflow, v0.3 scale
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

- [CSV Preparation & Upload Guide (`docs/csv-guide.md`)](docs/csv-guide.md)
- [API Contract (`docs/api-contract.md`)](docs/api-contract.md)
- [Architecture & Scale Path (`docs/architecture.md`)](docs/architecture.md)
- [Product & Statistical Decisions (`docs/product-decisions.md`)](docs/product-decisions.md)
- [Roadmap (`docs/roadmap.md`)](docs/roadmap.md)

## License

[MIT](LICENSE)
