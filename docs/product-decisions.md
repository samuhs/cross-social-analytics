# Product & Statistical Decisions (`v0.1` – `v0.2.1`)

This document records the core product, statistical, and architecture decisions behind `cross-social-analytics` so contributors understand *why* these guardrails exist and must preserve them as the project evolves.

---

## ADR-01: Local-First, Zero-API-Key Onboarding (`v0.1`)

- **Decision:** Ingest local file uploads alongside a preloaded 100% synthetic demo dataset (`demo`), with zero third-party OAuth keys or cloud credentials required.
- **Why:** Platform analytics APIs (TikTok Display/Research, YouTube Analytics, Instagram Graph) impose brittle review gates, restricted fields, and account-type prerequisites that block individual creators from adopting an open-source tool. Starting local-first guarantees privacy (creator data never leaves the local Docker instance), portability, and instant evaluation in under a minute.
- **Evolution:** Extended in v0.2 with generic CSV/JSON/Coletor import and local SQLite persistence; optional OAuth connectors remain scoped to multi-tenant scale (see [`docs/roadmap.md`](roadmap.md) and [`docs/architecture.md`](architecture.md)).

## ADR-02: Structural `null` Preservation (`v0.1`)

- **Decision:** Parse empty cells strictly as `None` / JSON `null`, display them as `—` in the UI, and return `null` for derived ratios when preconditions fail (`views == 0` for `core_engagement_rate`, `views < 100` for `shares_per_1k` / `followers_per_1k`, or `followers_gained is null`).
- **Why:** Missing telemetry across social platforms is structural (e.g., YouTube Shorts does not report `saves`; Instagram does not export 3s retention curves). Coercing empty cells to `0` would falsely report 0% retention or 0 saves, corrupting medians and triggering bogus "weak hook" insights.
- **Consequence:** Every parser test, analytics calculation, and UI component explicitly guards against `null` values and never fabricates metrics when source fields are missing.

## ADR-03: Robust Non-Parametric Statistics Over Naive Averages (`v0.1`)

- **Decision:** Use medians, trailing rolling medians (`window = 4`), Theil-Sen regression slopes (`scipy.stats.theilslopes`) guarded by `n >= 5`, and per-platform MAD Modified Z-scores (`0.6745 * (x - median) / MAD`, guarding `MAD == 0`, threshold `|M| >= 2.5`) on `log1p(views)` and `core_engagement_rate`.
- **Why:** Short-form video performance is heavily right-skewed: a single viral hit inflates arithmetic means and ordinary least-squares trend lines while masking whether baseline performance is actually improving or declining.
- **Consequence:**
  - `direction` (`up` / `flat` / `down`) is emitted only when `sample_size_n >= 5`; smaller samples return `insufficient_data` with no trend arrow in the UI.
  - Every automatic insight reports `sample_size_n` and structured `evidence` so creators can inspect the exact sample behind every claim.

## ADR-04: `< 48h` Maturing Video Shield (`v0.1`)

- **Decision:** Compute `age_days` and flag `maturing: true` whenever `age_days < 2.0`. Exclude maturing videos from MAD outlier scoring, cumulative `views` Theil-Sen fits/rolling medians, and overall/per-platform `median_video_views` (aligning `/overview` with `/cross-platform`), while keeping them visible and clearly badged.
- **Why:** Newly published videos accumulate views rapidly over their first 24–48 hours. Including them in cumulative view trends drags down the right edge of the slope (creating false downward trends), lowers platform medians, and triggers false negative outliers.
- **Consequence:** Maturing videos remain transparent in the UI (`excluded_maturing` in Outliers, hollow amber markers in Trends and Evolution, and `Maturing (<48h)` badges in Overview and Cross-Platform).

## ADR-05: Human-in-the-Loop Cross-Platform Matching (`v0.1`, persisted in `v0.2`)

- **Decision:** When videos omit `content_id`, compute candidate cross-platform pairs via normalized title similarity, publish-date proximity (`<= 14d` default), and duration delta (`<= 3s` when both durations exist), returning confidence scores and `match_reasons` with `requires_human_confirmation: true` — never silently mutating `content_id`. In v0.2, explicit 1-click Confirm/Reject actions persist links (`content_links`) and canonical rejections (`match_rejections`) in SQLite, while `confirm_match` rejects nonexistent `(platform, video_id)` references with HTTP `422`.
- **Why:** Creators often reuse similar hooks across different episodes or series. Silent auto-merging risks silently corrupting cross-platform comparisons; explainable suggestions plus persisted human decisions keep full control and auditability.

## ADR-06: Editorial Anti-Slop Motion Dashboard & Same-Origin Docker Proxy (`v0.1`)

- **Decision:** Build the frontend using `design-taste-frontend` principles — crisp paper-and-ink light canvas (plus dark toggle), zero violet/lavender/indigo palette accents, consistent platform identity, `tabular-nums` on every numeric readout, purposeful `motion/react` transitions respecting `prefers-reduced-motion` — served by a non-root Nginx container (`:3000`) that reverse-proxies `/api/` and `/health` to `backend:8000`.
- **Why:** Analytics tools should foreground data legibility and statistical caveats rather than decorative clutter. Proxying `/api/` through Nginx eliminates browser CORS configuration friction when running `docker compose up --build`.

---

## ADR-07: Local SQLite Persistence & Non-Destructive Multi-Snapshot Deduplication (`v0.2` / `v0.2.1`)

- **Decision:** Persist all datasets and snapshots in a single local SQLite database at `./data/local/analytics.db` (mounted via Docker Compose and excluded from Git). Key `video_snapshots` on `(dataset_id, platform, video_id, collected_at)`, use `COALESCE(excluded.col, existing.col)` on conflict, deduplicate all standard analytics views strictly by `(platform, video_id)` keeping `max(collected_at)`, and surface longitudinal deltas exclusively in `/snapshots/evolution`.
- **Why:**
  - Weekly creator exports overlap heavily with prior weeks. Summing views across snapshots would double-count cumulative view totals and destroy analytics integrity.
  - Partial re-imports (e.g., an export missing an optional retention column) must never wipe previously collected non-null metrics.
  - Protecting the preloaded `demo` dataset from deletion (`HTTP 400` in API, delete control hidden in UI) guarantees users always retain a working synthetic sandbox.

## ADR-08: 3-Step Import & Map, Canonical Instagram Shortcodes & Empty-Import `422` Guard (`v0.2` / `v0.2.1`)

- **Decision:**
  1. Split ingestion into zero-write **Preview** (`POST /import/preview`) with editable column mapping (`column_mapping`) and explicit **Commit** (`POST /import/commit`), supporting CSV, flat/nested JSON, and Coletor de Métricas per-platform `videos` dicts alongside PT/EN alias resolution (`espectadores_unicos > espectadores`) and new nullable fields (`watch_time_hours`, `audience_viewers`, `engaged_accounts`).
  2. Canonicalize Instagram `video_id` to the shortcode extracted from `/reel|reels|p|tv/<code>/` URLs (falling back to `shortcode > video_id > post_id`) so week-to-week ID drift between numeric IDs and shortcodes still deduplicates to one video.
  3. Inherit top-level `coletado_em` timestamp/timezone for date-only row `collected_at` (`YYYY-MM-DD`) when the calendar date matches (else keep `YYYY-MM-DDT00:00:00Z` without day shifting).
  4. Enforce an **empty-import guard**: 0 recognized rows warns and disables Commit in Step 2, and returns **HTTP `422`** on `/import/commit` without creating an empty dataset.
- **Why:** Real multi-platform exports exhibit schema drift across weeks, mixed locale formatting (`"12,4 mil"`, `"26,4%"`, `"0:56"`), and occasional unsupported file shapes. Separating preview from commit prevents silent empty datasets or corrupted imports while keeping raw exports usable without manual spreadsheet cleanup.

## ADR-09: Dynamic `maturing` in `v0.2.1` and Collection-Time Maturity Cutoff Deferred to `v0.3`

- **Decision:**
  - **Shipped in v0.2.1:** Evaluate `age_days` and `maturing` dynamically against the dataset's latest snapshot timestamp (`max(collected_at)` across the dataset) on deduplicated analytics endpoints, while keeping snapshot-time `age_days`/`maturing` on `/snapshots/evolution` history points.
  - **Planned for v0.3:** Add a collection-time maturity cutoff (`age_days < 2.0` *at the time that snapshot was captured*) when computing mature platform/overall median baselines.
- **Why:**
  - Without dynamic `maturing` in v0.2.1, a video appearing only in Week 1 (when it was `< 48h` old) remained permanently trapped in `maturing: true` even after Week 2 arrived and proved it was no longer freshly posted. Shipping dynamic `maturing` immediately in v0.2.1 fixes that user-visible stuck-badge defect.
  - However, when a video is **only** observed once at `< 48h` age and never re-collected in later weeks, its frozen view count is still an immature snapshot. Including such frozen immature observations in mature medians once `max(collected_at)` moves forward introduces a measured **+3.6% median bias** in validation checks. Separating collection-time maturity cutoffs into v0.3 preserves clean v0.2.1 semantics while giving v0.3 a well-defined statistical fix.

## ADR-10: Conservative Scope Boundary for Ambiguous Values (`v0.2.1` → `v0.3`)

- **Decision:** In v0.2.1, keep unparseable ranges (such as `"134-135"` or `"101/98"`), parenthetical annotations, top-level `resumo_semanal` ingestion, and split re-import counters (`inserted`/`updated`/`unchanged`) explicitly out of scope, preserving ambiguous values as `null` with an import warning.
- **Why:** Parsing ambiguous strings heuristically without clear domain rules risks silent numeric distortion (for instance, `"101/98"` is not an interval and must stay `null` with a warning even when v0.3 introduces midpoint parsing strictly for hyphenated ranges like `"134-135"`). Deferring these items to v0.3 keeps v0.2.1 focused, verifiable, and faithful to ADR-02.
