# Roadmap

## v0.1 — MVP (Shipped — PRs #1–#3)

Self-contained, zero-infrastructure Dockerized analytics engine and Motion dashboard:

- **FastAPI Analytics Backend (`backend/`):** Strict CSV parser preserving structural `null`s, normalized comparable metrics (`core_engagement_rate`, `shares_per_1k`, `followers_per_1k`), trailing rolling medians (`window = 4`), Theil-Sen slopes guarded by `n >= 5`, per-platform MAD Modified Z-score outlier detection (`|M| >= 2.5`) with `< 48h` maturing exclusion, evidence-backed automatic insights (`sample_size_n` + `evidence`), and explainable cross-platform match suggestions (`requires_human_confirmation: true`).
- **Motion Analytics Dashboard (`frontend/`):** Responsive Vite + React 19 + TypeScript + Tailwind + `motion/react` + Recharts dashboard covering the 5 core views (`Overview`, `Cross-Platform`, `Trends`, `Outliers & Maturing Watch`, `Insights & Matcher`), CSV upload modal with row/column validation feedback and template downloads, light/dark editorial canvas, and `tabular-nums` typography.
- **Synthetic Demo & Templates (`data/` + `scripts/`):** Deterministic synthetic generator (`seed = 42`) with realistic structural nulls, replay retention `> 100%`, viral outlier, maturing videos, cross-platform divergence, and unmatched candidates.
- **Docker & CI:** Multi-stage non-root containers (`backend` `:8000`, `frontend` Nginx `:3000` with `/api/` proxy), `docker-compose.yml` health checks, and GitHub Actions CI (`backend-ci` + `frontend-ci`).

---

## v0.2 & v0.2.1 — Creator Workflow & Ingestor Hardening (Shipped — PRs #4–#6)

Local SQLite persistence, multi-week snapshot tracking, generic PT/EN CSV/JSON ingestion, and persisted human-in-the-loop matching:

- **Local SQLite Persistence (`./data/local/`, gitignored):** Datasets, multi-week snapshots, confirmed `content_id` links, and rejected match pairs persist across container restarts, with idempotent schema migrations and `COALESCE` non-destructive upserts.
- **3-Step Import & Map Workflow:** Upload raw `.csv` or `.json` exports (including the Coletor de Métricas per-platform `videos` dict format), inspect inferred PT/EN column mappings, re-run preview on edit (`column_mapping`), append into existing datasets, and guard against empty imports (Step 2 crimson block + disabled commit; HTTP `422` on commit without creating empty datasets).
- **v0.2.1 Ingestor Hardening:** Canonical Instagram shortcode extraction from URLs (`/reel|reels|p|tv/<code>/`), same-day date-only `collected_at` timestamp inheritance, alias priority (`espectadores_unicos > espectadores`), new nullable metrics (`watch_time_hours`, `audience_viewers`, `engaged_accounts`), dynamic `age_days`/`maturing` relative to dataset `max(collected_at)`, and HTTP `422` validation on nonexistent `video_id` in `confirm_match`.
- **Saved Datasets Manager:** Switch across persisted SQLite datasets and delete non-demo datasets behind an explicit confirmation dialog (`demo` is never deletable).
- **6th Tab — Snapshot Evolution:** Track longitudinal growth (`prev_views → latest_views`, signed `delta_views`, `delta_days`, inline sparklines, per-video Recharts curve with hollow amber `maturing` rings) for videos with `>= 2` snapshots without ever summing views across collections.
- **Persisted Assisted Matcher:** 1-click Confirm / Reject actions with optimistic UI + rollback on error, **Decided links** panel (`confirmed_links` grouped by `content_id` + `rejected_pairs`), and immediate refresh of Cross-Platform and Overview views.

---

## v0.3 — Collector Telemetry Depth & CI E2E (Next)

Refine collector ingestion accuracy, re-import observability, statistical maturity handling, and automated end-to-end regression coverage:

- **`resumo_semanal` Import:** Parse and store top-level weekly account summaries from Coletor JSON exports into `page_snapshots` (currently safely ignored in v0.2.1).
- **Conservative Range Parser:** Parse hyphenated numeric ranges (e.g., `"134-135"`) using their midpoint with an explicit approximation warning; slash-separated values (e.g., `"101/98"`) remain `null` with a warning because they represent distinct or ambiguous counts rather than an interval.
- **Parenthetical Annotation Parser:** Extract clean base values from parenthetical annotations while recording a normalization warning.
- **Granular Re-Import Counters:** Report separate `inserted`, `updated`, and `unchanged` snapshot counters on `POST /api/v1/datasets/import/commit` so creators can audit overlap imports cleanly.
- **Collection-Time Maturity Cutoff (`< 2 days` at snapshot time):** Exclude snapshots whose age *at the moment of collection* was `< 2 days` from mature median baselines (addressing the measured `+3.6%` median bias documented in [`docs/product-decisions.md`](product-decisions.md)).
- **Playwright E2E in GitHub Actions CI:** Commit the headless Playwright E2E suite (covering synthetic Coletor 2-week import, Evolution deduplication, dynamic maturing, matcher persistence, 0-row/422 guards, and responsive `1440×900` / `390×844` layout checks) directly into the repository and run it in CI.

---

## v0.4+ — Multi-Tenant Scale (Aligned with [`docs/architecture.md`](architecture.md))

Evolve from local single-creator analytics to a hosted multi-creator platform:

- **Optional Official OAuth Connectors:** Scheduled read-only ingestion from YouTube Analytics & Data API v3, TikTok Display/Research API, and Instagram Graph API mapped into the same canonical schemas.
- **Asynchronous Ingestion & Workers:** Background job queue (Redis + Arq/Celery or Cloud Tasks) for large exports, scheduled platform syncs, and batch matching.
- **PostgreSQL + Parquet Analytical Storage:** Relational metadata and user state in PostgreSQL paired with partitioned Parquet snapshots queried via DuckDB/ClickHouse.
- **Multi-Tenant Authentication & Observability:** Workspace-scoped auth (JWT/OAuth2), upload quotas, structured telemetry (OpenTelemetry + Prometheus), and connector null-rate drift monitoring.
