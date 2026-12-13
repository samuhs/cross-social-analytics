# API Contract (`v1`)

Base URL (local / Docker): `http://localhost:8000`
Interactive OpenAPI docs: `http://localhost:8000/docs` | Raw schema: `http://localhost:8000/openapi.json`

## Conventions

- **CORS:** Enabled for origins in `CORS_ORIGINS` (default `http://localhost:3000,http://localhost:5173`).
- **Null semantics:** Empty CSV cells are preserved as JSON `null` and **never** coerced to `0`. Derived ratios return `null` when preconditions are unmet (`views == 0` for `core_engagement_rate`, `views < 100` for `shares_per_1k` / `followers_per_1k`, or `followers_gained == null`).
- **Platform query filter (`platforms`):** Accepts either comma-separated values (`?platforms=tiktok,youtube`) or repeated query parameters (`?platforms=tiktok&platforms=youtube`). Allowed values: `tiktok`, `youtube`, `instagram`.
- **Date filters (`date_from`, `date_to`):** ISO `YYYY-MM-DD`, inclusive.
- **Maturation flag (dynamic):** For deduplicated analytics endpoints (`/overview`, `/cross-platform`, `/trends`, `/outliers`, `/insights`), `age_days` and `maturing` (`age_days < 2.0`, `< 48h`) are evaluated dynamically against the dataset's latest snapshot timestamp (`max(collected_at)` across the dataset) so videos appearing only in an older collection never stay permanently `maturing`. Historical points in `/snapshots/evolution` retain their snapshot-time `age_days` and `maturing` values. Videos with `maturing: true` are excluded from outlier detection (returned separately in `excluded_maturing`), cumulative `views` trend fits/rolling medians, and platform/overall `median_video_views`.

---

## 1. Health Check

`GET /health`

```json
{
  "status": "ok",
  "service": "cross-social-analytics-backend",
  "version": "0.2.0",
  "datasets_loaded": 1
}
```

---

## 2. Download CSV Templates

`GET /api/v1/templates/{kind}`

- Path parameter: `kind` = `pages` | `videos`
- Response: `200 OK`, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="<kind>_template.csv"`

**Headers:**
- `pages`: `date,platform,period_days,views,followers_total,followers_net,likes,comments,shares,saves,profile_visits,unique_viewers,watch_time_hours,impressions,ctr_pct`
- `videos`: `content_id,platform,video_id,title,published_at,collected_at,views,likes,comments,shares,duration_sec,saves,reposts,followers_gained,unique_viewers,avg_watch_time_sec,completion_rate_pct,retention_3s_pct,retention_5s_pct,retention_30s_pct,stayed_to_watch_pct,url`

---

## 3. List & Delete Datasets

`GET /api/v1/datasets`

Preloaded with `dataset_id = "demo"` (persisted in SQLite at `CSA_DB_PATH`).

```json
{
  "datasets": [
    {
      "dataset_id": "demo",
      "name": "Synthetic Demo Dataset",
      "created_at": "2026-05-25T18:00:00Z",
      "updated_at": "2026-05-25T18:00:00Z",
      "pages_row_count": 36,
      "videos_row_count": 58,
      "unique_videos": 58,
      "raw_observations": 58,
      "snapshot_dates": ["2026-03-02", "2026-05-25"],
      "platforms": ["tiktok", "youtube", "instagram"],
      "is_demo": true
    }
  ]
}
```

`DELETE /api/v1/datasets/{dataset_id}`

Deletes a user dataset and all associated snapshots, confirmed links, and rejected pairs. Returns `400` if attempting to delete `"demo"`, `404` if not found.

```json
{
  "deleted": true,
  "dataset_id": "ds_a1b2c3d4e5"
}
```

---

## 4. Upload Dataset

`POST /api/v1/datasets/upload`

- Content-Type: `multipart/form-data`
- Form fields:
  - `pages_csv` (file, optional)
  - `videos_csv` (file, optional)
  - `name` (string, optional)
  - At least one of `pages_csv` or `videos_csv` must be provided (`400` otherwise).

```json
{
  "dataset_id": "ds_a1b2c3d4e5",
  "name": "Q2 Creator Export",
  "pages_row_count": 12,
  "videos_row_count": 24,
  "validation_errors": [
    {
      "file": "videos.csv",
      "row": 5,
      "column": "views",
      "message": "Expected integer, got 'N/A'"
    }
  ],
  "null_rates": {
    "pages": { "saves": 0.3333, "impressions": 0.6667 },
    "videos": { "retention_3s_pct": 0.3103, "stayed_to_watch_pct": 0.6552 }
  }
}
```

---

## 5. Overview

`GET /api/v1/datasets/{dataset_id}/overview`

Query params: `platforms`, `date_from`, `date_to`

> `median_video_views` (overall and per-platform) is computed over mature (`maturing == false`) videos — matching `/cross-platform`'s `platform_median_views` — falling back to all videos only when no mature videos exist in the filtered slice.

```json
{
  "dataset_id": "demo",
  "filters": { "platforms": null, "date_from": null, "date_to": null },
  "total_videos": 58,
  "mature_videos": 55,
  "maturing_videos": 3,
  "total_video_views": 470000,
  "median_video_views": 5100.0,
  "median_core_engagement_rate": 7.42,
  "median_shares_per_1k": 10.15,
  "median_followers_per_1k": 6.8,
  "total_page_snapshots": 36,
  "platforms": [
    {
      "platform": "tiktok",
      "videos_count": 21,
      "mature_videos_count": 20,
      "maturing_videos_count": 1,
      "total_video_views": 228000,
      "median_video_views": 6200.0,
      "median_core_engagement_rate": 7.65,
      "median_shares_per_1k": 11.2,
      "median_followers_per_1k": 8.1,
      "pages_snapshots_count": 12,
      "latest_followers_total": 16120,
      "total_page_views": 308000
    }
  ],
  "null_rates": {
    "pages": { "saves": 0.3333 },
    "videos": { "stayed_to_watch_pct": 0.6552 }
  }
}
```

---

## 6. Cross-Platform Comparison

`GET /api/v1/datasets/{dataset_id}/cross-platform`

Query params: `platforms`, `date_from`, `date_to`, `min_platforms` (int, default `2`, range `1..3`)

Groups videos by `content_id` and normalizes each platform's views against its own platform median (`relative_views_vs_platform_median`).

```json
{
  "dataset_id": "demo",
  "filters": { "platforms": null, "date_from": null, "date_to": null, "min_platforms": 2 },
  "platform_median_views": { "tiktok": 6350.0, "youtube": 5100.0, "instagram": 3050.0 },
  "total_cross_posted": 20,
  "items": [
    {
      "content_id": "CID-014",
      "platforms_count": 3,
      "platforms": ["tiktok", "youtube", "instagram"],
      "total_views": 39750,
      "leader_platform": "youtube",
      "relative_spread_ratio": 13.36,
      "entries": [
        {
          "platform": "youtube",
          "video_id": "yo_014",
          "title": "Local Analytics at Speed with DuckDB + Parquet",
          "published_at": "2026-04-27T15:00:00Z",
          "views": 32400,
          "core_engagement_rate": 7.1,
          "shares_per_1k": 10.2,
          "followers_per_1k": 26.0,
          "retention_3s_pct": 124.5,
          "completion_rate_pct": 48.2,
          "maturing": false,
          "age_days": 28.125,
          "relative_views_vs_platform_median": 6.35
        }
      ]
    }
  ]
}
```

---

## 7. Robust Trends

`GET /api/v1/datasets/{dataset_id}/trends`

Query params:
- `platforms`
- `metric` (default `views`)
  - Video granularity: `views`, `likes`, `comments`, `shares`, `saves`, `followers_gained`, `core_engagement_rate`, `shares_per_1k`, `followers_per_1k`, `retention_3s_pct`, `completion_rate_pct`, `avg_watch_time_sec`
  - Page granularity: `views`, `followers_total`, `followers_net`, `likes`, `comments`, `shares`, `saves`, `profile_visits`, `unique_viewers`, `watch_time_hours`, `impressions`, `ctr_pct`, `core_engagement_rate`
- `granularity`: `video` (default) | `page` | `weekly` | `daily`

Uses trailing rolling median (`window=4`) and Theil-Sen slope (`scipy.stats.theilslopes`). `direction` is `up` | `flat` | `down` **only when `sample_size_n >= 5`**, otherwise `insufficient_data`. For cumulative `views` on `granularity=video`, `maturing` (`< 48h`) videos are excluded from the Theil-Sen slope fit and rolling median calculation to avoid right-edge drag; maturing videos remain in `points` with `maturing: true` and `rolling_median: null`.

```json
{
  "dataset_id": "demo",
  "filters": { "platforms": null },
  "metric": "views",
  "granularity": "page",
  "consolidated": {
    "scope": "consolidated",
    "metric": "views",
    "granularity": "page",
    "rolling_window": 4,
    "sample_size_n": 12,
    "slope": 2510.5,
    "intercept": 41200.0,
    "direction": "up",
    "points": [
      {
        "timestamp": "2026-03-02",
        "value": 41619.0,
        "rolling_median": 41619.0,
        "label": null,
        "maturing": null
      }
    ]
  },
  "by_platform": []
}
```

---

## 8. Outliers (Per Platform, MAD Modified Z-Score)

`GET /api/v1/datasets/{dataset_id}/outliers`

Query params: `platforms`

Evaluates ONLY videos with `age_days >= 2.0` (`maturing == false`) AND `views >= 100`. Flags `|M| >= 2.5` on `log1p(views)` and/or `core_engagement_rate`. Maturing videos are returned in `excluded_maturing` so the UI can badge them transparently.

```json
{
  "dataset_id": "demo",
  "filters": { "platforms": null },
  "threshold_modified_z": 2.5,
  "min_age_days": 2.0,
  "min_views": 100,
  "baselines": [
    {
      "platform": "tiktok",
      "eligible_count": 20,
      "log1p_views_median": 8.76,
      "log1p_views_mad": 0.21,
      "core_engagement_median": 7.55,
      "core_engagement_mad": 0.72
    }
  ],
  "outliers": [
    {
      "content_id": "CID-006",
      "platform": "tiktok",
      "video_id": "ti_006",
      "title": "How Data Leakage Ruins ML Models",
      "published_at": "2026-03-25T15:00:00Z",
      "views": 94500,
      "core_engagement_rate": 7.82,
      "age_days": 61.125,
      "views_modified_z": 8.65,
      "engagement_modified_z": 0.25,
      "outlier_metrics": ["log1p_views"],
      "direction": "high"
    }
  ],
  "excluded_maturing": [
    {
      "content_id": "CID-020",
      "platform": "tiktok",
      "video_id": "ti_020",
      "title": "Live Benchmark: uv vs pip Install Speed",
      "published_at": "2026-05-25T00:00:00Z",
      "collected_at": "2026-05-25T18:00:00Z",
      "views": 640,
      "age_days": 0.75,
      "maturing": true,
      "exclusion_reason": "maturing (< 48h old)"
    }
  ],
  "excluded_low_views_count": 0
}
```

---

## 9. Automatic Insights

`GET /api/v1/datasets/{dataset_id}/insights`

Query params: `platforms`

Returns evidence-backed insights across `platform_affinity`, `hook_vs_depth`, and `top_conversion`. Every insight includes `sample_size_n` and `evidence`, and never fabricates metrics when fields are `null`.

```json
{
  "dataset_id": "demo",
  "filters": { "platforms": null },
  "total_insights": 5,
  "insights": [
    {
      "id": "platform-affinity-1",
      "type": "platform_affinity",
      "title": "CID-014 outperforms 13.36x stronger on youtube vs instagram",
      "summary": "Relative to each platform's median views, CID-014 reached 6.35x on youtube compared to 0.48x on instagram.",
      "sample_size_n": 3,
      "evidence": {
        "content_id": "CID-014",
        "top_platform": "youtube",
        "bottom_platform": "instagram",
        "relative_divergence_ratio": 13.36,
        "platforms": {}
      }
    }
  ]
}
```

---

## 10. Assisted Cross-Platform Matcher

`POST /api/v1/datasets/{dataset_id}/match-suggestions`

Optional JSON body:

```json
{
  "max_date_delta_days": 14,
  "max_duration_delta_sec": 3.0,
  "min_confidence": 0.45
}
```

Matches unmatched videos (`content_id == null`) against videos on **different platforms** using normalized title similarity, publish date proximity, and duration delta (when both durations are non-null). Suggestions always carry `requires_human_confirmation: true` and never mutate the dataset silently.

```json
{
  "dataset_id": "demo",
  "unmatched_videos_count": 2,
  "suggestions_count": 2,
  "suggestions": [
    {
      "source_video": {
        "video_id": "ig_unmatched_01",
        "platform": "instagram",
        "title": "Bootstrap Confidence Intervals in 10 Lines of Python",
        "published_at": "2026-05-18T16:00:00Z",
        "duration_sec": 41.0,
        "content_id": null
      },
      "candidate_video": {
        "video_id": "ti_018",
        "platform": "tiktok",
        "title": "Bootstrap Confidence Intervals in 10 Lines",
        "published_at": "2026-05-12T15:00:00Z",
        "duration_sec": 40.0,
        "content_id": "CID-018"
      },
      "suggested_content_id": "CID-018",
      "confidence": 0.85,
      "match_reasons": [
        "title_similarity=0.92",
        "publish_date_delta_days=6.0",
        "duration_delta_sec=1.0"
      ],
      "requires_human_confirmation": true
    }
  ]
}
```

---

## 11. Generic CSV / JSON Import (Preview & Commit — v0.2 / v0.2.1)

Supports raw CSV files with arbitrary headers and flat or nested weekly JSON exports — including `videos` as a per-platform dict (`{"tiktok": [...], "youtube": [...], "instagram": [...]}`), top-level `resumo_semanal` (ignored cleanly), `plataformas.{tiktok,youtube,instagram}`, and PT/EN alias mapping + null-safe normalizers (`"0:56"`, `"26,4%"`, `"+1"`, `"9.292"`, `"9,3 mil"`, `"2026-12-13 ~12:45 BRT"`).

**v0.2.1 Normalization & Ingestion Rules:**
- **Instagram canonical `video_id`:** Extracted from the video URL (`/reel/<code>/`, `/p/<code>/`, `/tv/<code>/`), falling back to `shortcode` / `post_id` / `video_id`.
- **Date-only `collected_at`:** When a row's `collected_at` is date-only (`YYYY-MM-DD`) and matches the top-level `coletado_em` calendar date, it inherits the full timestamp and timezone from the top-level `coletado_em`. Otherwise it stays at `YYYY-MM-DDT00:00:00Z` without shifting the calendar day.
- **Additional aliases & nullable columns:** `espectadores_unicos` / `espectadores` → `unique_viewers` (prefers `espectadores_unicos`), `tempo_medio_assistido` → `avg_watch_time_sec`, `tempo_assistido_h` → `watch_time_hours`, `publico_espectadores` → `audience_viewers`, `contas_engajadas` → `engaged_accounts`.
- **Upsert preservation:** Re-importing a snapshot on `(dataset_id, platform, video_id, collected_at)` uses `COALESCE(excluded.col, existing.col)` so partial re-imports with `null` never erase previously stored non-null values.
- **Empty-import guard:** `import/preview` emits a warning when 0 valid rows are recognized; `import/commit` returns **HTTP 422** without creating an empty dataset.

### Preview (Zero DB Writes)

`POST /api/v1/datasets/import/preview`

- Content-Type: `multipart/form-data`
- Form fields: `file` (`.csv` or `.json`, required), `pages_file` (optional `.csv`), `column_mapping` (optional JSON object string), `default_collected_at` (optional ISO/annotated timestamp), `dataset_id` (optional existing dataset id).

```json
{
  "detected_format": "json",
  "source_columns": ["post_id", "titulo", "publicado_brt", "visualizacoes", "curtidas"],
  "inferred_mapping": {
    "post_id": "video_id",
    "titulo": "title",
    "publicado_brt": "published_at",
    "visualizacoes": "views",
    "curtidas": "likes"
  },
  "sample_rows": [],
  "total_rows": 24,
  "valid_rows": 24,
  "pages_total_rows": 3,
  "pages_valid_rows": 3,
  "null_counts": { "saves": 8, "retention_3s_pct": 6 },
  "warnings": [
    { "row": 2, "column": "views", "message": "Approximate shorthand '9,3 mil' normalized to 9300" }
  ],
  "errors": []
}
```

### Commit (Create or Upsert Into Existing Dataset)

`POST /api/v1/datasets/import/commit`

- Content-Type: `multipart/form-data`
- Form fields: `file` (required), `pages_file` (optional), `column_mapping` (optional JSON), `default_collected_at` (optional), `dataset_id` (optional — appends/upserts snapshots into an existing dataset), `name` (optional — used when creating a new dataset).

```json
{
  "dataset_id": "ds_a1b2c3d4e5",
  "name": "Weekly Export",
  "raw_rows_processed": 24,
  "snapshots_upserted": 24,
  "unique_videos": 20,
  "overlap_videos_updated": 4,
  "pages_upserted": 3,
  "warnings": [],
  "errors": []
}
```

---

## 12. Multi-Snapshot Evolution (v0.2)

`GET /api/v1/datasets/{dataset_id}/snapshots/evolution`

All standard analytics endpoints (`/overview`, `/cross-platform`, `/trends`, `/outliers`, `/insights`, `/match-suggestions`) deduplicate `video_snapshots` by `(platform, video_id)` using strictly the **latest snapshot (`max(collected_at)`)**. This endpoint exposes longitudinal view growth for videos observed in `>= 2` snapshots.

```json
{
  "dataset_id": "ds_a1b2c3d4e5",
  "total_tracked_videos": 1,
  "items": [
    {
      "platform": "tiktok",
      "video_id": "tt_w1",
      "title": "Synthetic Caching Deep Dive",
      "content_id": "CID-001",
      "snapshot_count": 2,
      "prev_collected_at": "2026-12-03T18:00:00Z",
      "latest_collected_at": "2026-12-10T18:00:00Z",
      "prev_views": 1200,
      "latest_views": 6500,
      "delta_views": 5300,
      "delta_days": 7.0,
      "history": [
        {
          "collected_at": "2026-12-03T18:00:00Z",
          "views": 1200,
          "likes": 90,
          "comments": 8,
          "shares": 14,
          "age_days": 1.125,
          "maturing": true
        },
        {
          "collected_at": "2026-12-10T18:00:00Z",
          "views": 6500,
          "likes": 430,
          "comments": 28,
          "shares": 75,
          "age_days": 8.125,
          "maturing": false
        }
      ]
    }
  ]
}
```

---

## 13. Persisted Matcher Confirmations & Rejections (v0.2)

### List Persisted Links & Rejections

`GET /api/v1/datasets/{dataset_id}/matches`

```json
{
  "dataset_id": "ds_a1b2c3d4e5",
  "confirmed_links": [
    {
      "platform": "tiktok",
      "video_id": "tt_w1",
      "content_id": "CID-001",
      "updated_at": "2026-12-10T19:00:00Z"
    }
  ],
  "rejected_pairs": [
    {
      "a_platform": "instagram",
      "a_video_id": "ig_x",
      "b_platform": "tiktok",
      "b_video_id": "tt_y",
      "rejected_at": "2026-12-10T19:05:00Z"
    }
  ]
}
```

### Confirm Group or Reject Pair

`POST /api/v1/datasets/{dataset_id}/match-confirmations`

Confirm a group (auto-generates `CID-xxx` if `content_id` is omitted; overlaid automatically on all analytics endpoints and future snapshots). Returns **HTTP 422** if any referenced `(platform, video_id)` does not exist in the dataset:

```json
{
  "confirm": {
    "content_id": null,
    "videos": [
      { "platform": "tiktok", "video_id": "tt_w1" },
      { "platform": "youtube", "video_id": "yt_w1" }
    ]
  }
}
```

Or reject a candidate pair (stored canonically and excluded from future `POST /match-suggestions` calls):

```json
{
  "reject": {
    "source": { "platform": "instagram", "video_id": "ig_x" },
    "target": { "platform": "tiktok", "video_id": "tt_y" }
  }
}
```
