# API Contract (`v1`)

Base URL (local / Docker): `http://localhost:8000`
Interactive OpenAPI docs: `http://localhost:8000/docs` | Raw schema: `http://localhost:8000/openapi.json`

## Conventions

- **CORS:** Enabled for origins in `CORS_ORIGINS` (default `http://localhost:3000,http://localhost:5173`).
- **Null semantics:** Empty CSV cells are preserved as JSON `null` and **never** coerced to `0`. Derived ratios return `null` when preconditions are unmet (`views == 0` for `core_engagement_rate`, `views < 100` for `shares_per_1k` / `followers_per_1k`, or `followers_gained == null`).
- **Platform query filter (`platforms`):** Accepts either comma-separated values (`?platforms=tiktok,youtube`) or repeated query parameters (`?platforms=tiktok&platforms=youtube`). Allowed values: `tiktok`, `youtube`, `instagram`.
- **Date filters (`date_from`, `date_to`):** ISO `YYYY-MM-DD`, inclusive.
- **Maturation flag:** `age_days = (collected_at - published_at)` in days. Videos with `age_days < 2.0` (`< 48h`) are marked `maturing: true` and excluded from outlier detection (returned separately in `excluded_maturing`), cumulative `views` trend fits/rolling medians, and platform/overall `median_video_views` calculations.

---

## 1. Health Check

`GET /health`

```json
{
  "status": "ok",
  "service": "cross-social-analytics-backend",
  "version": "0.1.0",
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

## 3. List Datasets

`GET /api/v1/datasets`

Preloaded with `dataset_id = "demo"`.

```json
{
  "datasets": [
    {
      "dataset_id": "demo",
      "name": "Synthetic Demo Dataset",
      "created_at": "2026-05-25T18:00:00Z",
      "pages_row_count": 36,
      "videos_row_count": 58,
      "platforms": ["tiktok", "youtube", "instagram"],
      "is_demo": true
    }
  ]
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

Query params: `platforms`, `date_from`, `date_to`

> `median_video_views` (overall and per-platform) is computed over mature (`maturing == false`) videos — matching `/cross-platform`'s `platform_median_views` — falling back to all videos only when no mature videos exist in the filtered slice., `min_platforms` (int, default `2`, range `1..3`)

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
