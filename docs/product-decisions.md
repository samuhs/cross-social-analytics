# Product & Statistical Decisions (v0.1)

This document records the core product, statistical, and design decisions behind `cross-social-analytics` v0.1 so contributors understand *why* these guardrails exist and must be preserved as the project grows.

---

## ADR-01: CSV-First, Zero-API-Key Onboarding

- **Decision:** Ingest standardized `videos.csv` and `pages.csv` uploads alongside a preloaded 100% synthetic demo dataset (`demo`), with zero third-party OAuth keys or cloud credentials required.
- **Why:** Platform analytics APIs (TikTok Display/Research, YouTube Analytics, Instagram Graph) impose brittle review gates, restricted fields, and account-type prerequisites that block individual creators from trying an open-source tool. Starting CSV-first guarantees privacy (data stays local in Docker), portability, and instant evaluation in under a minute.
- **Trade-off:** Creators export/format CSVs manually in v0.1. An interactive raw-export column mapper is planned for v0.2, and optional OAuth connectors for v0.3 (see [`docs/roadmap.md`](roadmap.md) and [`docs/architecture.md`](architecture.md)).

## ADR-02: Structural `null` Preservation (Never Coerce Missing Cells to `0`)

- **Decision:** Parse empty CSV cells strictly as `None` / JSON `null`, display them as `—` in the UI, and return `null` for derived ratios when preconditions fail (`views == 0` for `core_engagement_rate`, `views < 100` for `shares_per_1k` / `followers_per_1k`, or `followers_gained is null`).
- **Why:** Missing telemetry across social platforms is structural (e.g. YouTube Shorts does not report `saves`; Instagram does not export 3s retention curves). Coercing empty cells to `0` would falsely report 0% retention or 0 saves, corrupting medians and triggering bogus "weak hook" insights.
- **Consequence:** Every parser test, analytics calculation, and UI component explicitly guards against `null` values and never fabricates metrics when source fields are missing.

## ADR-03: Robust Non-Parametric Statistics Over Naive Averages

- **Decision:** Use medians, trailing rolling medians (`window = 4`), Theil-Sen regression slopes (`scipy.stats.theilslopes`) guarded by `n >= 5`, and per-platform MAD Modified Z-scores (`0.6745 * (x - median) / MAD`, guarding `MAD == 0`, threshold `|M| >= 2.5`) on `log1p(views)` and `core_engagement_rate`.
- **Why:** Short-form video performance is heavily right-skewed: a single 100k-view viral hit inflates arithmetic means and ordinary least-squares trend lines while masking whether baseline performance is actually improving or declining.
- **Consequence:**
  - `direction` (`up` / `flat` / `down`) is emitted only when `sample_size_n >= 5`; smaller samples return `insufficient_data` with no trend arrow in the UI.
  - Every automatic insight reports `sample_size_n` and structured `evidence` so creators can inspect the exact sample behind every claim.

## ADR-04: `< 48h` Maturing Video Shield

- **Decision:** Compute `age_days = (collected_at - published_at)` and flag `maturing: true` whenever `age_days < 2.0`. Exclude maturing videos from MAD outlier scoring, cumulative `views` Theil-Sen fits/rolling medians, and overall/per-platform `median_video_views` (aligning `/overview` with `/cross-platform`), while keeping them visible and clearly badged.
- **Why:** Newly published videos accumulate views over their first 24–48 hours. Including them in cumulative view trends drags down the right edge of the slope (creating false downward trends), lowers platform medians, and triggers false negative outliers.
- **Consequence:** Maturing videos remain transparent in the UI (`excluded_maturing` in Outliers, hollow amber markers in Trends, and `Maturing (<48h)` badges in Overview and Cross-Platform).

## ADR-05: Human-in-the-Loop Cross-Platform Matching

- **Decision:** When videos omit `content_id`, compute candidate cross-platform pairs via normalized title similarity, publish-date proximity (`<= 14d` default), and duration delta (`<= 3s` when both durations exist), returning confidence scores and `match_reasons` with `requires_human_confirmation: true` — never silently mutating `content_id`.
- **Why:** Creators often reuse similar hooks across different episodes or series. Silent auto-merging risks silently corrupting cross-platform comparisons; explainable suggestions keep humans in control.

## ADR-06: Editorial Anti-Slop Motion Dashboard & Same-Origin Docker Proxy

- **Decision:** Build the frontend using `design-taste-frontend` principles — crisp paper-and-ink light canvas (plus dark toggle), zero violet/lavender palette accents, consistent platform identity, `tabular-nums` on every numeric readout, purposeful `motion/react` transitions respecting `prefers-reduced-motion` — served by a non-root Nginx container (`:3000`) that reverse-proxies `/api/` and `/health` to `backend:8000`.
- **Why:** Analytics tools should foreground data legibility and statistical caveats rather than decorative clutter. Proxying `/api/` through Nginx eliminates browser CORS configuration friction when running `docker compose up --build`.
