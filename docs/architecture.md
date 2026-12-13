# Architecture & Scale Path

## MVP Architecture (Stage 1)

`cross-social-analytics` starts as a self-contained, zero-infrastructure Dockerized Python/FastAPI analytics engine designed for immediate local execution and open-source transparency:

```text
+-----------------------+        HTTP/JSON (CORS)        +-----------------------------+
|  Frontend / Dashboard | <----------------------------> |   FastAPI Backend (:8000)   |
|  (Stage 3)            |                                |                             |
+-----------------------+                                |  - api/routes.py (v1 API)   |
                                                         |  - services/csv_parser.py   |
+-----------------------+                                |  - services/analytics.py    |
|  User CSV Exports     | -- multipart upload ---------> |  - services/store.py        |
|  (pages + videos)     |                                +--------------+--------------+
+-----------------------+                                               |
                                                                        v
                                                         +-----------------------------+
                                                         |  In-Memory DatasetStore     |
                                                         |  + Preloaded Synthetic Demo |
                                                         |  (data/demo, data/templates)|
                                                         +-----------------------------+
```

### Design Principles

1. **Explicit null semantics:** Empty CSV cells represent unavailable platform telemetry (e.g., YouTube Shorts lacks `saves`, Instagram lacks 3s retention curves) and are preserved as `null` end-to-end — never silently coerced to `0`.
2. **Robust non-parametric statistics:** Social media distributions are heavily right-skewed. The engine relies on medians, rolling medians, Theil-Sen slopes (`n >= 5` guard), and MAD-based modified Z-scores on `log1p(views)` and `core_engagement_rate` rather than fragile parametric means/standard deviations.
3. **Transparent maturation guards:** Videos younger than 48h (`age_days < 2.0`) are flagged `maturing = true` and excluded from outlier detection while still surfaced explicitly in API responses so users understand why they are not yet judged.
4. **Human-in-the-loop cross-platform matching:** Videos missing `content_id` are never auto-merged silently; the matcher returns explainable confidence scores and reasons for explicit user confirmation.

---

## Production Scale Path

When evolving from a single-user local MVP to a hosted multi-creator platform:

### 1. Persistence Layer (DuckDB → PostgreSQL)
- **Single-node analytics:** Swap `DatasetStore` behind a repository interface to **DuckDB** backed by partitioned Parquet files (`datasets/<dataset_id>/videos.parquet`) for fast vectorized aggregations over millions of rows with zero server overhead.
- **Multi-tenant SaaS:** Store metadata, user accounts, match confirmations, and dataset catalogs in **PostgreSQL**, keeping analytical snapshots in Parquet/object storage (S3/GCS) queried via DuckDB or ClickHouse.

### 2. Asynchronous Ingestion & Job Queue
- Offload large CSV uploads, scheduled platform syncs, and heavy cross-platform matching to an async worker queue (**Celery / Dramatiq / Arq + Redis** or **Cloud Tasks**), returning `202 Accepted` with a pollable job status endpoint.

### 3. Official OAuth Platform Connectors
- Replace manual CSV exports with scheduled read-only connectors for:
  - **YouTube Analytics & Data API v3** (OAuth 2.0)
  - **TikTok Research / Display API** (OAuth 2.0)
  - **Instagram Graph API** (Meta Business OAuth)
- Map every connector output into the exact canonical `PageRow` and `VideoRow` contract so downstream analytics remain connector-agnostic.

### 4. Multi-Tenant Auth & Security
- Add JWT / OAuth2 session middleware (e.g., Auth.js / Clerk / Supabase Auth) scoping every `dataset_id` by `workspace_id`.
- Enforce upload size caps, MIME/encoding validation, rate limiting, and secret management via cloud KMS/Vault.

### 5. Observability & MLOps
- **Telemetry:** Structured JSON logging, OpenTelemetry traces, and Prometheus metrics (request latency, upload validation failure rates, dataset sizes).
- **Analytics quality monitoring:** Track drift in null rates per connector, monitor matcher acceptance rates from human confirmations to calibrate title/date/duration weights, and version analytical rule sets alongside stored snapshots for full reproducibility.
