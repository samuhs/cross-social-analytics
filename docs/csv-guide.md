# CSV Preparation & Upload Guide

> **Looking for v0.2 generic CSV/JSON import, Coletor de Métricas dict exports, PT/EN aliases, or multi-snapshot appending?** See [`docs/import-guide.md`](import-guide.md).

`cross-social-analytics` accepts two standardized UTF-8 CSV files: **`videos.csv`** (per-video snapshots across platforms) and **`pages.csv`** (periodic channel/account snapshots). You can import files via the 3-step **Import Data** modal (`POST /api/v1/datasets/import/preview` + `/commit`) or upload canonical CSVs directly via `POST /api/v1/datasets/upload`.

## Downloading Clean Templates

Grab ready-to-fill header-only templates either:

- Directly inside the dashboard (**Upload CSV** → `videos_template.csv` / `pages_template.csv`),
- Via HTTP from a running stack:
  - `GET /api/v1/templates/videos`
  - `GET /api/v1/templates/pages`
- Or from the repository under [`data/templates/videos_template.csv`](../data/templates/videos_template.csv) and [`data/templates/pages_template.csv`](../data/templates/pages_template.csv).

---

## Core Data-Integrity Rules

1. **Leave unavailable metrics blank — NEVER fill them with `0`.**
   Platforms expose different telemetry (for example, YouTube Shorts has no `saves` column, Instagram Reels exports omit 3-second retention curves, and TikTok lacks `stayed_to_watch_pct`). Empty CSV cells are parsed strictly as `null` and rendered in the UI as `—`. Entering `0` for an unavailable metric would distort medians, engagement rates, and insights.
2. **Allowed `platform` values:** `tiktok`, `youtube`, `instagram` (case-insensitive on upload, normalized to lowercase). Any other platform value produces a row-level validation error.
3. **ISO dates and timestamps:**
   - `pages.csv` `date`: `YYYY-MM-DD` (e.g. `2026-05-18`).
   - `videos.csv` `published_at` and `collected_at`: ISO date (`2026-05-18`) or ISO-8601 datetime (`2026-05-18T15:00:00Z` or `+00:00`). `collected_at` must not be earlier than `published_at`.
4. **Linking cross-posted videos with `content_id`:**
   Assign the same string `content_id` (e.g. `CID-014`) to every platform's version of the same creative so it appears in **Cross-Platform Comparison** and **Platform Affinity** insights.
   - If you leave `content_id` blank on uploaded rows, ingestion still succeeds cleanly — open **Insights & Matcher** and run the **Assisted Cross-Platform Matcher** (`POST /api/v1/datasets/{id}/match-suggestions`) to review candidate matches across platforms with confidence scores and match reasons (**never auto-merged silently**).
5. **Replay retention above `100%` is valid:**
   `retention_3s_pct` (as well as `retention_5s_pct` and `retention_30s_pct`) accepts values greater than `100` (e.g. `118.4` or `135.4` on YouTube Shorts when viewers loop the opening seconds). Both the backend parser and the dashboard charts preserve values above `100%` without clamping.
6. **Maturing shield (`< 48h`):**
   For every video row, the engine computes `age_days = (collected_at - published_at)` in days. Videos with `age_days < 2.0` (`< 48h`) are automatically flagged `maturing: true` and excluded from:
   - per-platform MAD outlier detection (surfaced separately in **Maturing Videos Excluded**),
   - cumulative `views` Theil-Sen trend fits and rolling medians (still plotted as hollow amber markers with `rolling_median: null`),
   - overall and per-platform `median_video_views`.

---

## `videos.csv` Schema

Exact header from [`data/templates/videos_template.csv`](../data/templates/videos_template.csv):

```csv
content_id,platform,video_id,title,published_at,collected_at,views,likes,comments,shares,duration_sec,saves,reposts,followers_gained,unique_viewers,avg_watch_time_sec,completion_rate_pct,retention_3s_pct,retention_5s_pct,retention_30s_pct,stayed_to_watch_pct,url
```

| Column | Required | Type / Constraints | Notes |
|---|---|---|---|
| `content_id` | Nullable (required header) | string or empty | Shared ID linking the same video across platforms; leave empty to use the Assisted Matcher |
| `platform` | Yes | `tiktok` \| `youtube` \| `instagram` | Normalized to lowercase |
| `video_id` | Yes | non-empty string | Platform-specific video identifier |
| `title` | Yes | non-empty string | Platform-specific title or caption |
| `published_at` | Yes | ISO date or datetime | When the video went live |
| `collected_at` | Yes | ISO date or datetime (`>= published_at`) | When the metrics snapshot was exported |
| `views` | Yes | int `>= 0` | Total views at `collected_at` |
| `likes` | Yes | int `>= 0` | Total likes |
| `comments` | Yes | int `>= 0` | Total comments |
| `shares` | Yes | int `>= 0` | Total shares |
| `duration_sec` | Optional | float `> 0` | Video length in seconds (used by Assisted Matcher when available) |
| `saves` | Optional | int `>= 0` | Typically blank on YouTube |
| `reposts` | Optional | int `>= 0` | Optional platform repost count |
| `followers_gained` | Optional | int `>= 0` | Used for `followers_per_1k` when `views >= 100` |
| `unique_viewers` | Optional | int `>= 0` | Distinct viewers if exported |
| `avg_watch_time_sec` | Optional | float `>= 0` | Average watch duration in seconds |
| `completion_rate_pct` | Optional | float `>= 0` | Full-video completion percentage |
| `retention_3s_pct` | Optional | float `>= 0` (allows `> 100`) | 3-second retention %; replay values like `135.4` are valid |
| `retention_5s_pct` | Optional | float `>= 0` (allows `> 100`) | 5-second retention % |
| `retention_30s_pct` | Optional | float `>= 0` (allows `> 100`) | 30-second retention % |
| `stayed_to_watch_pct` | Optional | float `0..100` | YouTube Shorts "stayed to watch" % (blank on TikTok/Instagram) |
| `url` | Optional | string | Direct link to the published video |

---

## `pages.csv` Schema

Exact header from [`data/templates/pages_template.csv`](../data/templates/pages_template.csv):

```csv
date,platform,period_days,views,followers_total,followers_net,likes,comments,shares,saves,profile_visits,unique_viewers,watch_time_hours,impressions,ctr_pct
```

| Column | Required | Type / Constraints | Notes |
|---|---|---|---|
| `date` | Yes | ISO date `YYYY-MM-DD` | Snapshot period date |
| `platform` | Yes | `tiktok` \| `youtube` \| `instagram` | Normalized to lowercase |
| `period_days` | Yes | int `> 0` | Window length covered by the snapshot (e.g. `7` for weekly, `1` for daily) |
| `views` | Yes | int `>= 0` | Total channel/account views in the period |
| `followers_total` | Yes | int `>= 0` | Cumulative follower/subscriber count at `date` |
| `followers_net` | Optional | int (may be negative) | Net follower change over the period |
| `likes` | Optional | int `>= 0` | Period likes |
| `comments` | Optional | int `>= 0` | Period comments |
| `shares` | Optional | int `>= 0` | Period shares |
| `saves` | Optional | int `>= 0` | Period saves (typically blank on YouTube) |
| `profile_visits` | Optional | int `>= 0` | Profile visits in the period |
| `unique_viewers` | Optional | int `>= 0` | Distinct viewers in the period |
| `watch_time_hours` | Optional | float `>= 0` | Total watch time in hours |
| `impressions` | Optional | int `>= 0` | Channel impressions (e.g. YouTube Studio) |
| `ctr_pct` | Optional | float `0..100` | Click-through rate percentage |

---

## Validation Feedback on Upload

When you upload files via the UI or `POST /api/v1/datasets/upload`, valid rows are ingested immediately into a new `dataset_id`, while invalid rows are skipped and returned in `validation_errors` with exact `file`, 1-indexed `row` (header is row `1`, first data row is row `2`), `column`, and error `message`. The response also includes a `null_rates` summary per column so you can audit missing telemetry immediately.
