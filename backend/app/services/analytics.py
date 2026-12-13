"""Core cross-platform social analytics engine.

Implements normalized comparable metrics, robust rolling medians, Theil-Sen
trend estimation, MAD-based modified Z-score outlier detection, automatic
evidence-backed insights, and assisted cross-platform video matching.
"""

from __future__ import annotations

import difflib
import math
import re
import unicodedata
from collections import defaultdict
from datetime import date
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import theilslopes

from app.models.schemas import (
    CrossPlatformItem,
    CrossPlatformResponse,
    CrossPlatformVideoEntry,
    ExcludedVideoItem,
    InsightItem,
    InsightsResponse,
    MatchCandidateVideo,
    MatchSuggestionItem,
    MatchSuggestionsRequest,
    MatchSuggestionsResponse,
    OutlierDirection,
    OutliersResponse,
    OutlierVideoItem,
    OverviewResponse,
    PageRow,
    Platform,
    PlatformOutlierBaseline,
    PlatformOverview,
    TrendDirection,
    TrendPoint,
    TrendSeries,
    TrendsResponse,
    VideoRow,
)
from app.services.csv_parser import PAGES_ALL_COLUMNS, VIDEOS_ALL_COLUMNS, compute_null_rates

PLATFORMS_ORDER: tuple[Platform, ...] = ("tiktok", "youtube", "instagram")
OUTLIER_Z_THRESHOLD = 2.5
MIN_TREND_POINTS = 5
FLAT_SLOPE_DEADBAND_RATIO = 0.01  # 1% of median scale per step
MIN_OUTLIER_VIEWS = 100
MIN_MATURE_AGE_DAYS = 2.0


def _median_or_none(values: list[float | int | None]) -> float | None:
    clean = [float(v) for v in values if v is not None and not math.isnan(float(v))]
    if not clean:
        return None
    return round(float(np.median(clean)), 4)


def filter_pages(
    pages: list[PageRow],
    platforms: list[Platform] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[PageRow]:
    result = pages
    if platforms:
        allowed = set(platforms)
        result = [p for p in result if p.platform in allowed]
    if date_from is not None:
        result = [p for p in result if p.date >= date_from]
    if date_to is not None:
        result = [p for p in result if p.date <= date_to]
    return sorted(result, key=lambda p: (p.date, p.platform))


def filter_videos(
    videos: list[VideoRow],
    platforms: list[Platform] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[VideoRow]:
    result = videos
    if platforms:
        allowed = set(platforms)
        result = [v for v in result if v.platform in allowed]
    if date_from is not None:
        result = [v for v in result if v.published_at.date() >= date_from]
    if date_to is not None:
        result = [v for v in result if v.published_at.date() <= date_to]
    return sorted(result, key=lambda v: (v.published_at, v.platform, v.video_id))


def compute_rolling_median(values: list[float | None], window: int = 4) -> list[float | None]:
    """Compute trailing rolling median over valid observations without coercing nulls to 0."""
    if not values:
        return []
    series = pd.Series([np.nan if v is None else float(v) for v in values], dtype="float64")
    rolled = series.rolling(window=window, min_periods=1).median()
    out: list[float | None] = []
    for raw, rval in zip(values, rolled, strict=True):
        if raw is None or pd.isna(rval):
            out.append(None)
        else:
            out.append(round(float(rval), 4))
    return out


def compute_theil_sen(
    values: list[float | None],
) -> tuple[int, float | None, float | None, TrendDirection]:
    """Estimate Theil-Sen slope/intercept and trend direction with n >= 5 guard."""
    indexed = [(idx, float(v)) for idx, v in enumerate(values) if v is not None]
    n = len(indexed)
    if n < 2:
        return n, None, None, "insufficient_data"

    x = np.array([pair[0] for pair in indexed], dtype="float64")
    y = np.array([pair[1] for pair in indexed], dtype="float64")
    res = theilslopes(y, x)
    slope = float(res.slope)
    intercept = float(res.intercept)

    if n < MIN_TREND_POINTS:
        return n, round(slope, 4), round(intercept, 4), "insufficient_data"

    median_scale = abs(float(np.median(y)))
    if median_scale < 1e-9:
        iqr = float(np.percentile(y, 75) - np.percentile(y, 25))
        median_scale = max(iqr, float(np.max(np.abs(y))), 1.0)

    deadband = FLAT_SLOPE_DEADBAND_RATIO * median_scale
    if abs(slope) <= deadband:
        direction: TrendDirection = "flat"
    elif slope > 0:
        direction = "up"
    else:
        direction = "down"

    return n, round(slope, 4), round(intercept, 4), direction


def compute_modified_z_scores(
    values: list[float],
) -> tuple[float | None, float | None, list[float]]:
    """Compute modified Z-scores using MAD: 0.6745 * (x - median) / MAD, guarding MAD == 0."""
    if not values:
        return None, None, []
    arr = np.array(values, dtype="float64")
    med = float(np.median(arr))
    mad = float(np.median(np.abs(arr - med)))
    if mad == 0.0:
        return round(med, 4), 0.0, [0.0 for _ in values]
    scores = [round(float(0.6745 * (x - med) / mad), 4) for x in arr]
    return round(med, 4), round(mad, 4), scores


def _page_metric_value(row: PageRow, metric: str) -> float | None:
    if metric == "core_engagement_rate":
        if (
            row.views > 0
            and row.likes is not None
            and row.comments is not None
            and row.shares is not None
        ):
            return round(((row.likes + row.comments + row.shares) / row.views) * 100.0, 4)
        return None
    val = getattr(row, metric, None)
    return float(val) if val is not None else None


def _video_metric_value(row: VideoRow, metric: str) -> float | None:
    val = getattr(row, metric, None)
    return float(val) if val is not None else None


def compute_overview(
    dataset_id: str,
    pages: list[PageRow],
    videos: list[VideoRow],
    platforms: list[Platform] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> OverviewResponse:
    f_pages = filter_pages(pages, platforms=platforms, date_from=date_from, date_to=date_to)
    f_videos = filter_videos(videos, platforms=platforms, date_from=date_from, date_to=date_to)

    active_platforms = platforms or [
        p
        for p in PLATFORMS_ORDER
        if any(v.platform == p for v in f_videos) or any(pg.platform == p for pg in f_pages)
    ]

    platform_summaries: list[PlatformOverview] = []
    for plat in active_platforms:
        p_vids = [v for v in f_videos if v.platform == plat]
        p_pages = [pg for pg in f_pages if pg.platform == plat]
        mature = [v for v in p_vids if not v.maturing]
        maturing = [v for v in p_vids if v.maturing]

        latest_followers = p_pages[-1].followers_total if p_pages else None
        total_page_views = sum(pg.views for pg in p_pages) if p_pages else None
        views_median_pool = mature if mature else p_vids

        platform_summaries.append(
            PlatformOverview(
                platform=plat,
                videos_count=len(p_vids),
                mature_videos_count=len(mature),
                maturing_videos_count=len(maturing),
                total_video_views=sum(v.views for v in p_vids),
                median_video_views=_median_or_none([v.views for v in views_median_pool]),
                median_core_engagement_rate=_median_or_none(
                    [v.core_engagement_rate for v in p_vids]
                ),
                median_shares_per_1k=_median_or_none([v.shares_per_1k for v in p_vids]),
                median_followers_per_1k=_median_or_none([v.followers_per_1k for v in p_vids]),
                pages_snapshots_count=len(p_pages),
                latest_followers_total=latest_followers,
                total_page_views=total_page_views,
            )
        )

    mature_videos_list = [v for v in f_videos if not v.maturing]
    mature_total = len(mature_videos_list)
    maturing_total = len(f_videos) - mature_total
    overall_views_pool = mature_videos_list if mature_videos_list else f_videos

    return OverviewResponse(
        dataset_id=dataset_id,
        filters={
            "platforms": platforms,
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
        },
        total_videos=len(f_videos),
        mature_videos=mature_total,
        maturing_videos=maturing_total,
        total_video_views=sum(v.views for v in f_videos),
        median_video_views=_median_or_none([v.views for v in overall_views_pool]),
        median_core_engagement_rate=_median_or_none([v.core_engagement_rate for v in f_videos]),
        median_shares_per_1k=_median_or_none([v.shares_per_1k for v in f_videos]),
        median_followers_per_1k=_median_or_none([v.followers_per_1k for v in f_videos]),
        total_page_snapshots=len(f_pages),
        platforms=platform_summaries,
        null_rates={
            "pages": compute_null_rates(f_pages, PAGES_ALL_COLUMNS),
            "videos": compute_null_rates(f_videos, VIDEOS_ALL_COLUMNS),
        },
    )


def _platform_median_views(videos: list[VideoRow]) -> dict[str, float | None]:
    medians: dict[str, float | None] = {}
    for plat in PLATFORMS_ORDER:
        p_vids = [v for v in videos if v.platform == plat]
        mature = [v for v in p_vids if not v.maturing]
        pool = mature if mature else p_vids
        if pool:
            medians[plat] = _median_or_none([v.views for v in pool])
    return medians


def compute_cross_platform(
    dataset_id: str,
    videos: list[VideoRow],
    platforms: list[Platform] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    min_platforms: int = 2,
) -> CrossPlatformResponse:
    f_videos = filter_videos(videos, platforms=platforms, date_from=date_from, date_to=date_to)
    plat_medians = _platform_median_views(f_videos)

    grouped: dict[str, list[VideoRow]] = defaultdict(list)
    for vid in f_videos:
        if vid.content_id:
            grouped[vid.content_id].append(vid)

    items: list[CrossPlatformItem] = []
    for cid, cid_videos in sorted(grouped.items()):
        distinct_platforms = sorted(
            {v.platform for v in cid_videos},
            key=lambda p: PLATFORMS_ORDER.index(p),
        )
        if len(distinct_platforms) < min_platforms:
            continue

        entries: list[CrossPlatformVideoEntry] = []
        rel_by_platform: dict[Platform, float] = {}
        for vid in sorted(cid_videos, key=lambda v: PLATFORMS_ORDER.index(v.platform)):
            med = plat_medians.get(vid.platform)
            rel = round(vid.views / med, 4) if med and med > 0 else None
            if rel is not None:
                rel_by_platform[vid.platform] = max(rel_by_platform.get(vid.platform, 0.0), rel)
            entries.append(
                CrossPlatformVideoEntry(
                    platform=vid.platform,
                    video_id=vid.video_id,
                    title=vid.title,
                    published_at=vid.published_at,
                    views=vid.views,
                    core_engagement_rate=vid.core_engagement_rate,
                    shares_per_1k=vid.shares_per_1k,
                    followers_per_1k=vid.followers_per_1k,
                    retention_3s_pct=vid.retention_3s_pct,
                    completion_rate_pct=vid.completion_rate_pct,
                    maturing=vid.maturing,
                    age_days=vid.age_days,
                    relative_views_vs_platform_median=rel,
                )
            )

        leader: Platform | None = None
        spread_ratio: float | None = None
        if rel_by_platform:
            leader = max(rel_by_platform, key=lambda p: rel_by_platform[p])
            min_rel = min(rel_by_platform.values())
            max_rel = max(rel_by_platform.values())
            if min_rel > 0:
                spread_ratio = round(max_rel / min_rel, 4)

        items.append(
            CrossPlatformItem(
                content_id=cid,
                platforms_count=len(distinct_platforms),
                platforms=distinct_platforms,
                total_views=sum(v.views for v in cid_videos),
                leader_platform=leader,
                relative_spread_ratio=spread_ratio,
                entries=entries,
            )
        )

    items.sort(key=lambda it: (it.relative_spread_ratio or 0.0, it.total_views), reverse=True)

    return CrossPlatformResponse(
        dataset_id=dataset_id,
        filters={
            "platforms": platforms,
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
            "min_platforms": min_platforms,
        },
        platform_median_views=plat_medians,
        total_cross_posted=len(items),
        items=items,
    )


def _build_trend_series(
    scope: str,
    metric: str,
    granularity: str,
    timestamps: list[str],
    values: list[float | None],
    labels: list[str | None],
    maturing_flags: list[bool | None],
    window: int,
    exclude_maturing: bool = False,
) -> TrendSeries:
    if exclude_maturing:
        mature_indices = [idx for idx, mat in enumerate(maturing_flags) if not mat]
        mature_vals = [values[idx] for idx in mature_indices]
        mature_rolled = compute_rolling_median(mature_vals, window=window)
        rolled: list[float | None] = [None] * len(values)
        for idx, rval in zip(mature_indices, mature_rolled, strict=True):
            rolled[idx] = rval
        n, slope, intercept, direction = compute_theil_sen(mature_vals)
    else:
        rolled = compute_rolling_median(values, window=window)
        n, slope, intercept, direction = compute_theil_sen(values)
    points = [
        TrendPoint(
            timestamp=ts,
            value=round(v, 4) if v is not None else None,
            rolling_median=rm,
            label=lbl,
            maturing=mat,
        )
        for ts, v, rm, lbl, mat in zip(
            timestamps, values, rolled, labels, maturing_flags, strict=True
        )
    ]
    return TrendSeries(
        scope=scope,
        metric=metric,
        granularity=granularity,
        rolling_window=window,
        sample_size_n=n,
        slope=slope,
        intercept=intercept,
        direction=direction,
        points=points,
    )


def compute_trends(
    dataset_id: str,
    pages: list[PageRow],
    videos: list[VideoRow],
    platforms: list[Platform] | None = None,
    metric: str = "views",
    granularity: str = "video",
) -> TrendsResponse:
    use_pages = granularity in ("page", "weekly", "daily")
    rolling_window = 4

    if use_pages:
        f_pages = filter_pages(pages, platforms=platforms)
        active_platforms = platforms or [
            p for p in PLATFORMS_ORDER if any(pg.platform == p for pg in f_pages)
        ]

        # Consolidated: aggregate by date (sum for count metrics, median for rate metrics)
        by_date: dict[date, list[PageRow]] = defaultdict(list)
        for pg in f_pages:
            by_date[pg.date].append(pg)

        cons_ts: list[str] = []
        cons_vals: list[float | None] = []
        rate_metrics = {"core_engagement_rate", "ctr_pct"}
        for dt in sorted(by_date):
            vals = [_page_metric_value(pg, metric) for pg in by_date[dt]]
            clean = [v for v in vals if v is not None]
            cons_ts.append(dt.isoformat())
            if not clean:
                cons_vals.append(None)
            elif metric in rate_metrics:
                cons_vals.append(float(np.median(clean)))
            else:
                cons_vals.append(float(sum(clean)))

        consolidated = _build_trend_series(
            scope="consolidated",
            metric=metric,
            granularity=granularity,
            timestamps=cons_ts,
            values=cons_vals,
            labels=[None] * len(cons_ts),
            maturing_flags=[None] * len(cons_ts),
            window=rolling_window,
        )

        by_platform: list[TrendSeries] = []
        for plat in active_platforms:
            p_rows = [pg for pg in f_pages if pg.platform == plat]
            by_platform.append(
                _build_trend_series(
                    scope=plat,
                    metric=metric,
                    granularity=granularity,
                    timestamps=[pg.date.isoformat() for pg in p_rows],
                    values=[_page_metric_value(pg, metric) for pg in p_rows],
                    labels=[None] * len(p_rows),
                    maturing_flags=[None] * len(p_rows),
                    window=rolling_window,
                )
            )
    else:
        f_videos = filter_videos(videos, platforms=platforms)
        active_platforms = platforms or [
            p for p in PLATFORMS_ORDER if any(v.platform == p for v in f_videos)
        ]

        exclude_maturing = metric == "views"

        consolidated = _build_trend_series(
            scope="consolidated",
            metric=metric,
            granularity=granularity,
            timestamps=[v.published_at.isoformat() for v in f_videos],
            values=[_video_metric_value(v, metric) for v in f_videos],
            labels=[v.video_id for v in f_videos],
            maturing_flags=[v.maturing for v in f_videos],
            window=rolling_window,
            exclude_maturing=exclude_maturing,
        )

        by_platform = []
        for plat in active_platforms:
            p_vids = [v for v in f_videos if v.platform == plat]
            by_platform.append(
                _build_trend_series(
                    scope=plat,
                    metric=metric,
                    granularity=granularity,
                    timestamps=[v.published_at.isoformat() for v in p_vids],
                    values=[_video_metric_value(v, metric) for v in p_vids],
                    labels=[v.video_id for v in p_vids],
                    maturing_flags=[v.maturing for v in p_vids],
                    window=rolling_window,
                    exclude_maturing=exclude_maturing,
                )
            )

    return TrendsResponse(
        dataset_id=dataset_id,
        filters={"platforms": platforms},
        metric=metric,
        granularity=granularity,
        consolidated=consolidated,
        by_platform=by_platform,
    )


def compute_outliers(
    dataset_id: str,
    videos: list[VideoRow],
    platforms: list[Platform] | None = None,
) -> OutliersResponse:
    f_videos = filter_videos(videos, platforms=platforms)
    active_platforms = platforms or [
        p for p in PLATFORMS_ORDER if any(v.platform == p for v in f_videos)
    ]

    excluded_maturing: list[ExcludedVideoItem] = []
    excluded_low_views_count = 0
    eligible_by_platform: dict[Platform, list[VideoRow]] = defaultdict(list)

    for vid in f_videos:
        if vid.maturing or vid.age_days < MIN_MATURE_AGE_DAYS:
            excluded_maturing.append(
                ExcludedVideoItem(
                    content_id=vid.content_id,
                    platform=vid.platform,
                    video_id=vid.video_id,
                    title=vid.title,
                    published_at=vid.published_at,
                    collected_at=vid.collected_at,
                    views=vid.views,
                    age_days=vid.age_days,
                    maturing=True,
                    exclusion_reason="maturing (< 48h old)",
                )
            )
            continue
        if vid.views < MIN_OUTLIER_VIEWS:
            excluded_low_views_count += 1
            continue
        eligible_by_platform[vid.platform].append(vid)

    baselines: list[PlatformOutlierBaseline] = []
    outliers: list[OutlierVideoItem] = []

    for plat in active_platforms:
        pool = eligible_by_platform.get(plat, [])
        log_views = [math.log1p(v.views) for v in pool]
        v_med, v_mad, v_scores = compute_modified_z_scores(log_views)

        eng_indices = [idx for idx, v in enumerate(pool) if v.core_engagement_rate is not None]
        eng_vals = [float(pool[idx].core_engagement_rate) for idx in eng_indices]  # type: ignore[arg-type]
        e_med, e_mad, e_scores_raw = compute_modified_z_scores(eng_vals)
        e_score_by_idx = dict(zip(eng_indices, e_scores_raw, strict=True))

        baselines.append(
            PlatformOutlierBaseline(
                platform=plat,
                eligible_count=len(pool),
                log1p_views_median=v_med,
                log1p_views_mad=v_mad,
                core_engagement_median=e_med,
                core_engagement_mad=e_mad,
            )
        )

        for idx, vid in enumerate(pool):
            vz = v_scores[idx] if idx < len(v_scores) else None
            ez = e_score_by_idx.get(idx)
            flagged: list[str] = []
            if vz is not None and abs(vz) >= OUTLIER_Z_THRESHOLD:
                flagged.append("log1p_views")
            if ez is not None and abs(ez) >= OUTLIER_Z_THRESHOLD:
                flagged.append("core_engagement_rate")

            if flagged:
                dominant_z = max(
                    [z for z in (vz, ez) if z is not None],
                    key=lambda z: abs(z),
                )
                direction: OutlierDirection = "high" if dominant_z >= 0 else "low"
                outliers.append(
                    OutlierVideoItem(
                        content_id=vid.content_id,
                        platform=vid.platform,
                        video_id=vid.video_id,
                        title=vid.title,
                        published_at=vid.published_at,
                        views=vid.views,
                        core_engagement_rate=vid.core_engagement_rate,
                        age_days=vid.age_days,
                        views_modified_z=vz,
                        engagement_modified_z=ez,
                        outlier_metrics=flagged,
                        direction=direction,
                    )
                )

    outliers.sort(
        key=lambda o: max(abs(o.views_modified_z or 0.0), abs(o.engagement_modified_z or 0.0)),
        reverse=True,
    )

    return OutliersResponse(
        dataset_id=dataset_id,
        filters={"platforms": platforms},
        baselines=baselines,
        outliers=outliers,
        excluded_maturing=excluded_maturing,
        excluded_low_views_count=excluded_low_views_count,
    )


def compute_insights(
    dataset_id: str,
    videos: list[VideoRow],
    platforms: list[Platform] | None = None,
) -> InsightsResponse:
    f_videos = filter_videos(videos, platforms=platforms)
    insights: list[InsightItem] = []

    # 1. Platform affinity: cross-posted content_id in >= 2 platforms with strong divergence
    plat_medians = _platform_median_views(f_videos)
    grouped: dict[str, list[VideoRow]] = defaultdict(list)
    for vid in f_videos:
        if vid.content_id and not vid.maturing:
            grouped[vid.content_id].append(vid)

    affinity_candidates: list[tuple[float, str, dict[str, Any], int]] = []
    for cid, cid_vids in grouped.items():
        by_plat: dict[Platform, VideoRow] = {}
        for vid in cid_vids:
            if vid.platform not in by_plat or vid.views > by_plat[vid.platform].views:
                by_plat[vid.platform] = vid
        if len(by_plat) < 2:
            continue

        rel_scores: dict[str, float] = {}
        detail: dict[str, Any] = {}
        for plat, vid in by_plat.items():
            med = plat_medians.get(plat)
            if med and med > 0:
                rel = round(vid.views / med, 2)
                rel_scores[plat] = rel
                detail[plat] = {
                    "video_id": vid.video_id,
                    "title": vid.title,
                    "views": vid.views,
                    "platform_median_views": med,
                    "views_vs_platform_median": rel,
                }

        if len(rel_scores) >= 2:
            top_plat = max(rel_scores, key=lambda p: rel_scores[p])
            bot_plat = min(rel_scores, key=lambda p: rel_scores[p])
            if rel_scores[bot_plat] > 0:
                ratio = round(rel_scores[top_plat] / rel_scores[bot_plat], 2)
                if ratio >= 2.0:
                    affinity_candidates.append(
                        (
                            ratio,
                            cid,
                            {
                                "content_id": cid,
                                "top_platform": top_plat,
                                "bottom_platform": bot_plat,
                                "relative_divergence_ratio": ratio,
                                "platforms": detail,
                            },
                            len(rel_scores),
                        )
                    )

    affinity_candidates.sort(key=lambda item: item[0], reverse=True)
    for rank, (ratio, cid, evidence, n_plats) in enumerate(affinity_candidates[:3], start=1):
        top_p = evidence["top_platform"]
        bot_p = evidence["bottom_platform"]
        top_rel = evidence["platforms"][top_p]["views_vs_platform_median"]
        bot_rel = evidence["platforms"][bot_p]["views_vs_platform_median"]
        insights.append(
            InsightItem(
                id=f"platform-affinity-{rank}",
                type="platform_affinity",
                title=f"{cid} outperforms {ratio}x stronger on {top_p} vs {bot_p}",
                summary=(
                    f"Relative to each platform's median views, {cid} reached {top_rel}x on "
                    f"{top_p} compared to {bot_rel}x on {bot_p}."
                ),
                sample_size_n=n_plats,
                evidence=evidence,
            )
        )

    # 2. Hook vs. depth diagnosis (strictly where retention_3s_pct & completion_rate_pct exist)
    hook_depth_pool = [
        v
        for v in f_videos
        if not v.maturing
        and v.retention_3s_pct is not None
        and v.completion_rate_pct is not None
    ]
    if hook_depth_pool:
        strong_hook_dropoff = [
            v
            for v in hook_depth_pool
            if v.retention_3s_pct is not None
            and v.completion_rate_pct is not None
            and v.retention_3s_pct >= 75.0
            and v.completion_rate_pct < 22.0
        ]
        if strong_hook_dropoff:
            strong_hook_dropoff.sort(
                key=lambda v: (v.retention_3s_pct or 0.0) - (v.completion_rate_pct or 0.0),
                reverse=True,
            )
            insights.append(
                InsightItem(
                    id="hook-vs-depth-dropoff",
                    type="hook_vs_depth",
                    title="Strong 3s hook followed by steep mid-video drop-off",
                    summary=(
                        f"{len(strong_hook_dropoff)} of {len(hook_depth_pool)} videos with "
                        "retention data achieved >=75% 3s retention but <22% completion rate, "
                        "signaling strong openings that lose pacing mid-video."
                    ),
                    sample_size_n=len(hook_depth_pool),
                    evidence={
                        "evaluated_with_non_null_metrics": len(hook_depth_pool),
                        "flagged_count": len(strong_hook_dropoff),
                        "examples": [
                            {
                                "content_id": v.content_id,
                                "video_id": v.video_id,
                                "platform": v.platform,
                                "title": v.title,
                                "retention_3s_pct": v.retention_3s_pct,
                                "completion_rate_pct": v.completion_rate_pct,
                            }
                            for v in strong_hook_dropoff[:3]
                        ],
                    },
                )
            )

        weak_hook_deep_watch = [
            v
            for v in hook_depth_pool
            if v.retention_3s_pct is not None
            and v.completion_rate_pct is not None
            and v.retention_3s_pct < 60.0
            and v.completion_rate_pct >= 35.0
        ]
        if weak_hook_deep_watch:
            weak_hook_deep_watch.sort(
                key=lambda v: v.completion_rate_pct or 0.0,
                reverse=True,
            )
            insights.append(
                InsightItem(
                    id="hook-vs-depth-deep-watch",
                    type="hook_vs_depth",
                    title="Modest 3s hook paired with strong completion depth",
                    summary=(
                        f"{len(weak_hook_deep_watch)} of {len(hook_depth_pool)} videos with "
                        f"retention data had <60% 3s retention yet >=35% completion rate — "
                        f"strong body content that could scale with a sharper first 3 seconds."
                    ),
                    sample_size_n=len(hook_depth_pool),
                    evidence={
                        "evaluated_with_non_null_metrics": len(hook_depth_pool),
                        "flagged_count": len(weak_hook_deep_watch),
                        "examples": [
                            {
                                "content_id": v.content_id,
                                "video_id": v.video_id,
                                "platform": v.platform,
                                "title": v.title,
                                "retention_3s_pct": v.retention_3s_pct,
                                "completion_rate_pct": v.completion_rate_pct,
                            }
                            for v in weak_hook_deep_watch[:3]
                        ],
                    },
                )
            )

    # 3. Top conversion: leaders in shares_per_1k and followers_per_1k (views >= 100)
    share_pool = [v for v in f_videos if not v.maturing and v.shares_per_1k is not None]
    if share_pool:
        share_pool.sort(key=lambda v: v.shares_per_1k or 0.0, reverse=True)
        leader = share_pool[0]
        median_shares = _median_or_none([v.shares_per_1k for v in share_pool])
        insights.append(
            InsightItem(
                id="top-conversion-shares",
                type="top_conversion",
                title=(
                    f"Top shareability: {leader.video_id} ({leader.platform}) "
                    f"at {leader.shares_per_1k:.1f} shares/1k"
                ),
                summary=(
                    f"'{leader.title}' leads eligible videos (views >= 100) in shares per 1k views "
                    f"({leader.shares_per_1k:.2f} vs dataset median {median_shares:.2f})."
                    if median_shares is not None
                    else f"'{leader.title}' leads eligible videos in shares per 1k views."
                ),
                sample_size_n=len(share_pool),
                evidence={
                    "metric": "shares_per_1k",
                    "median_shares_per_1k": median_shares,
                    "leaders": [
                        {
                            "content_id": v.content_id,
                            "video_id": v.video_id,
                            "platform": v.platform,
                            "title": v.title,
                            "views": v.views,
                            "shares": v.shares,
                            "shares_per_1k": v.shares_per_1k,
                        }
                        for v in share_pool[:3]
                    ],
                },
            )
        )

    follower_pool = [v for v in f_videos if not v.maturing and v.followers_per_1k is not None]
    if follower_pool:
        follower_pool.sort(key=lambda v: v.followers_per_1k or 0.0, reverse=True)
        leader = follower_pool[0]
        median_foll = _median_or_none([v.followers_per_1k for v in follower_pool])
        insights.append(
            InsightItem(
                id="top-conversion-followers",
                type="top_conversion",
                title=(
                    f"Top follower conversion: {leader.video_id} ({leader.platform}) "
                    f"at {leader.followers_per_1k:.1f} followers/1k"
                ),
                summary=(
                    f"'{leader.title}' leads eligible videos (views >= 100, non-null "
                    f"followers_gained) at {leader.followers_per_1k:.2f} followers/1k views "
                    f"(median {median_foll:.2f})."
                    if median_foll is not None
                    else f"'{leader.title}' leads eligible videos in follower conversion."
                ),
                sample_size_n=len(follower_pool),
                evidence={
                    "metric": "followers_per_1k",
                    "median_followers_per_1k": median_foll,
                    "leaders": [
                        {
                            "content_id": v.content_id,
                            "video_id": v.video_id,
                            "platform": v.platform,
                            "title": v.title,
                            "views": v.views,
                            "followers_gained": v.followers_gained,
                            "followers_per_1k": v.followers_per_1k,
                        }
                        for v in follower_pool[:3]
                    ],
                },
            )
        )

    return InsightsResponse(
        dataset_id=dataset_id,
        filters={"platforms": platforms},
        total_insights=len(insights),
        insights=insights,
    )


_STOPWORDS = {
    "a",
    "an",
    "the",
    "in",
    "on",
    "of",
    "to",
    "for",
    "with",
    "and",
    "or",
    "your",
    "how",
    "why",
    "is",
    "are",
    "shorts",
    "reel",
}


def _normalize_title(title: str) -> str:
    decomposed = unicodedata.normalize("NFKD", title.lower())
    ascii_only = decomposed.encode("ascii", "ignore").decode("ascii")
    no_hashtags = re.sub(r"#\w+", " ", ascii_only)
    alnum = re.sub(r"[^a-z0-9\s]+", " ", no_hashtags)
    return re.sub(r"\s+", " ", alnum).strip()


def _title_similarity(title_a: str, title_b: str) -> float:
    norm_a = _normalize_title(title_a)
    norm_b = _normalize_title(title_b)
    if not norm_a or not norm_b:
        return 0.0

    seq_ratio = difflib.SequenceMatcher(None, norm_a, norm_b).ratio()
    tokens_a = {t for t in norm_a.split() if t not in _STOPWORDS and len(t) > 1}
    tokens_b = {t for t in norm_b.split() if t not in _STOPWORDS and len(t) > 1}
    if tokens_a and tokens_b:
        jaccard = len(tokens_a & tokens_b) / len(tokens_a | tokens_b)
        overlap = len(tokens_a & tokens_b) / min(len(tokens_a), len(tokens_b))
        token_score = 0.5 * jaccard + 0.5 * overlap
    else:
        token_score = seq_ratio

    return round(0.4 * seq_ratio + 0.6 * token_score, 4)


def compute_match_suggestions(
    dataset_id: str,
    videos: list[VideoRow],
    request: MatchSuggestionsRequest,
    rejected_pairs: set[tuple[str, str]] | None = None,
) -> MatchSuggestionsResponse:
    unmatched = [v for v in videos if v.content_id is None]
    suggestions: list[MatchSuggestionItem] = []
    seen_pairs: set[tuple[str, str]] = set()
    excluded_pairs = rejected_pairs or set()

    for src in unmatched:
        for cand in videos:
            if src.video_id == cand.video_id and src.platform == cand.platform:
                continue
            if src.platform == cand.platform:
                continue

            pair_key = tuple(
                sorted([f"{src.platform}:{src.video_id}", f"{cand.platform}:{cand.video_id}"])
            )
            if pair_key in excluded_pairs:
                continue
            if cand.content_id is None and pair_key in seen_pairs:
                continue

            date_delta_days = abs((src.published_at - cand.published_at).total_seconds()) / 86400.0
            if date_delta_days > request.max_date_delta_days:
                continue

            duration_delta: float | None = None
            if src.duration_sec is not None and cand.duration_sec is not None:
                duration_delta = abs(src.duration_sec - cand.duration_sec)
                if duration_delta > request.max_duration_delta_sec:
                    continue

            title_sim = _title_similarity(src.title, cand.title)
            date_score = max(0.0, 1.0 - (date_delta_days / max(request.max_date_delta_days, 1)))

            reasons = [
                f"title_similarity={title_sim:.2f}",
                f"publish_date_delta_days={date_delta_days:.1f}",
            ]
            if duration_delta is not None:
                dur_score = max(
                    0.0, 1.0 - (duration_delta / max(request.max_duration_delta_sec, 1.0))
                )
                confidence = round(0.60 * title_sim + 0.25 * date_score + 0.15 * dur_score, 4)
                reasons.append(f"duration_delta_sec={duration_delta:.1f}")
            else:
                confidence = round(0.70 * title_sim + 0.30 * date_score, 4)
                reasons.append("duration_not_compared (null in one or both videos)")

            if confidence < request.min_confidence:
                continue

            seen_pairs.add(pair_key)
            suggestions.append(
                MatchSuggestionItem(
                    source_video=MatchCandidateVideo(
                        video_id=src.video_id,
                        platform=src.platform,
                        title=src.title,
                        published_at=src.published_at,
                        duration_sec=src.duration_sec,
                        content_id=src.content_id,
                    ),
                    candidate_video=MatchCandidateVideo(
                        video_id=cand.video_id,
                        platform=cand.platform,
                        title=cand.title,
                        published_at=cand.published_at,
                        duration_sec=cand.duration_sec,
                        content_id=cand.content_id,
                    ),
                    suggested_content_id=cand.content_id,
                    confidence=min(1.0, max(0.0, confidence)),
                    match_reasons=reasons,
                    requires_human_confirmation=True,
                )
            )

    suggestions.sort(key=lambda item: item.confidence, reverse=True)

    return MatchSuggestionsResponse(
        dataset_id=dataset_id,
        unmatched_videos_count=len(unmatched),
        suggestions_count=len(suggestions),
        suggestions=suggestions,
    )
