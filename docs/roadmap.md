# Roadmap

## v0.1 — MVP (Shipped)

Self-contained, zero-infrastructure Dockerized analytics engine and Motion dashboard:

- **FastAPI Analytics Backend (`backend/`):** Strict CSV parser preserving structural `null`s, normalized comparable metrics (`core_engagement_rate`, `shares_per_1k`, `followers_per_1k`), trailing rolling medians (`window = 4`), Theil-Sen slopes guarded by `n >= 5`, per-platform MAD Modified Z-score outlier detection (`|M| >= 2.5`) with `< 48h` maturing exclusion, evidence-backed automatic insights (`sample_size_n` + `evidence`), and explainable cross-platform match suggestions (`requires_human_confirmation: true`).
- **Motion Analytics Dashboard (`frontend/`):** Responsive Vite + React 19 + TypeScript + Tailwind + `motion/react` + Recharts dashboard covering all 5 views (`Overview`, `Cross-Platform`, `Trends`, `Outliers & Maturing Watch`, `Insights & Matcher`), CSV upload modal with row/column validation feedback and template downloads, light/dark editorial canvas, and `tabular-nums` typography.
- **Synthetic Demo & Templates (`data/` + `scripts/`):** Deterministic synthetic generator (`seed = 42`) with realistic structural nulls, replay retention `> 100%`, viral outlier, maturing videos, cross-platform divergence, and unmatched candidates.
- **Docker & CI:** Multi-stage non-root containers (`backend` `:8000`, `frontend` Nginx `:3000` with `/api/` proxy), `docker-compose.yml` health checks, and GitHub Actions CI (`backend-ci` + `frontend-ci`).

---

## v0.2 — Creator Workflow (Next)

Reduce manual CSV friction and preserve creator decisions across restarts:

- **Local Persistence (SQLite / DuckDB):** Persist uploaded datasets and metadata across container restarts instead of in-memory storage only.
- **Interactive Raw-Export Column Mapper:** Map native exports from **TikTok Studio**, **YouTube Studio**, and **Instagram Insights** directly into the canonical `videos.csv` / `pages.csv` schemas inside the UI without spreadsheet editing.
- **Saved Matcher Confirmations:** One-click approve/reject workflow in the Assisted Matcher that writes confirmed `content_id` links back to persisted datasets with an audit trail.
- **Multi-Channel Profiles:** Switch cleanly between separate creator channels or brand accounts inside one instance.
- **Report Export (PNG / PDF / Markdown):** Export clean cross-platform snapshots and insight briefs for weekly creator reviews or sponsor decks.

---

## v0.3 — Multi-Tenant Scale (Aligned with [`docs/architecture.md`](architecture.md))

Evolve from local single-creator analytics to a hosted multi-creator platform:

- **Optional Official OAuth Connectors:** Scheduled read-only ingestion from YouTube Analytics & Data API v3, TikTok Display/Research API, and Instagram Graph API mapped into the same canonical schemas.
- **Asynchronous Ingestion & Workers:** Background job queue (Redis + Arq/Celery or Cloud Tasks) for large CSV uploads, scheduled platform syncs, and batch matching.
- **PostgreSQL + Parquet Analytical Storage:** Relational metadata and user state in PostgreSQL paired with partitioned Parquet snapshots queried via DuckDB/ClickHouse.
- **Multi-Tenant Authentication & Observability:** Workspace-scoped auth (JWT/OAuth2), upload quotas, structured telemetry (OpenTelemetry + Prometheus), and connector null-rate drift monitoring.
