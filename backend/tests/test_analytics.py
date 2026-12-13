"""Unit tests for trends, MAD outliers, automatic insights, and assisted matching."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.models.schemas import MatchSuggestionsRequest, VideoRow
from app.services.analytics import (
    compute_cross_platform,
    compute_insights,
    compute_match_suggestions,
    compute_modified_z_scores,
    compute_outliers,
    compute_overview,
    compute_rolling_median,
    compute_theil_sen,
    compute_trends,
)
from app.services.csv_parser import compute_video_derived_fields


def _make_video(
    *,
    video_id: str,
    platform: str = "tiktok",
    content_id: str | None = "CID-1",
    title: str = "Test Video",
    views: int = 5000,
    likes: int = 300,
    comments: int = 20,
    shares: int = 40,
    followers_gained: int | None = 25,
    age_hours: float = 120.0,
    published_at: datetime | None = None,
    duration_sec: float | None = 45.0,
    retention_3s_pct: float | None = 72.0,
    completion_rate_pct: float | None = 30.0,
) -> VideoRow:
    collected = datetime(2026, 5, 25, 18, 0, 0, tzinfo=UTC)
    pub = published_at or (collected - timedelta(hours=age_hours))
    derived = compute_video_derived_fields(
        views=views,
        likes=likes,
        comments=comments,
        shares=shares,
        followers_gained=followers_gained,
        published_at=pub,
        collected_at=collected,
    )
    return VideoRow(
        content_id=content_id,
        platform=platform,  # type: ignore[arg-type]
        video_id=video_id,
        title=title,
        published_at=pub,
        collected_at=collected,
        views=views,
        likes=likes,
        comments=comments,
        shares=shares,
        duration_sec=duration_sec,
        followers_gained=followers_gained,
        retention_3s_pct=retention_3s_pct,
        completion_rate_pct=completion_rate_pct,
        **derived,
    )


def test_theil_sen_enforces_n_ge_5_guard_and_direction() -> None:
    n, slope, _, direction = compute_theil_sen([100.0, 200.0, 300.0, 400.0])
    assert n == 4
    assert slope is not None
    assert direction == "insufficient_data"

    n_up, slope_up, _, dir_up = compute_theil_sen([100.0, 120.0, 145.0, 170.0, 210.0])
    assert n_up == 5
    assert slope_up is not None and slope_up > 0
    assert dir_up == "up"

    _, _, _, dir_down = compute_theil_sen([500.0, 420.0, 360.0, 300.0, 240.0])
    assert dir_down == "down"

    _, _, _, dir_flat = compute_theil_sen([1000.0, 1002.0, 999.0, 1001.0, 1000.0])
    assert dir_flat == "flat"


def test_rolling_median_preserves_nulls() -> None:
    rolled = compute_rolling_median([10.0, None, 30.0, 50.0, 70.0], window=4)
    assert rolled[0] == 10.0
    assert rolled[1] is None
    assert rolled[2] == 20.0
    assert rolled[3] == 30.0
    assert rolled[4] == 50.0


def test_modified_z_guards_zero_mad() -> None:
    med, mad, scores = compute_modified_z_scores([5.0, 5.0, 5.0, 5.0])
    assert med == 5.0
    assert mad == 0.0
    assert scores == [0.0, 0.0, 0.0, 0.0]


def test_outliers_exclude_maturing_and_low_views_and_flag_viral() -> None:
    base_views = [4000, 4200, 4500, 4800, 5000, 5200, 5400]
    videos = [_make_video(video_id=f"v{i}", views=v) for i, v in enumerate(base_views)]
    # Clear viral outlier (mature, views >= 100)
    videos.append(
        _make_video(video_id="viral", views=150000, likes=9000, comments=600, shares=1200)
    )
    # Maturing video (< 48h) with extreme views MUST be excluded, NOT flagged as outlier
    videos.append(_make_video(video_id="fresh_viral", views=250000, age_hours=12.0))
    # Low-view video (< 100) MUST be excluded
    videos.append(_make_video(video_id="tiny", views=50, likes=3, comments=0, shares=0))

    res = compute_outliers("test", videos)
    outlier_ids = [o.video_id for o in res.outliers]
    assert "viral" in outlier_ids
    assert "fresh_viral" not in outlier_ids
    assert "tiny" not in outlier_ids

    assert [e.video_id for e in res.excluded_maturing] == ["fresh_viral"]
    assert res.excluded_low_views_count == 1


def test_insights_never_fabricate_when_retention_is_null() -> None:
    # Only Instagram videos with null retention/completion
    videos = [
        _make_video(
            video_id=f"ig_{i}",
            platform="instagram",
            content_id=f"CID-{i}",
            views=2000 + i * 200,
            retention_3s_pct=None,
            completion_rate_pct=None,
        )
        for i in range(4)
    ]
    res = compute_insights("test", videos)
    assert all(ins.type != "hook_vs_depth" for ins in res.insights)
    assert all(ins.sample_size_n > 0 and isinstance(ins.evidence, dict) for ins in res.insights)


def test_assisted_matcher_suggests_cross_platform_only_without_auto_merge() -> None:
    t0 = datetime(2026, 5, 10, 12, 0, 0, tzinfo=UTC)
    videos = [
        _make_video(
            video_id="tt_known",
            platform="tiktok",
            content_id="CID-100",
            title="Docker Multi-Stage Builds in 30 Seconds",
            published_at=t0,
            duration_sec=42.0,
        ),
        _make_video(
            video_id="ig_unmatched",
            platform="instagram",
            content_id=None,
            title="Docker Multi Stage Builds Explained in 30 Seconds",
            published_at=t0 + timedelta(days=3),
            duration_sec=43.0,
        ),
        # Same platform should NEVER be matched
        _make_video(
            video_id="ig_other",
            platform="instagram",
            content_id="CID-101",
            title="Docker Multi Stage Builds Explained in 30 Seconds",
            published_at=t0 + timedelta(days=1),
            duration_sec=43.0,
        ),
        # Outside 14d window should be rejected
        _make_video(
            video_id="yt_old",
            platform="youtube",
            content_id="CID-102",
            title="Docker Multi-Stage Builds in 30 Seconds",
            published_at=t0 + timedelta(days=30),
            duration_sec=42.0,
        ),
        # Duration delta > 3s should be rejected
        _make_video(
            video_id="yt_long",
            platform="youtube",
            content_id="CID-103",
            title="Docker Multi-Stage Builds in 30 Seconds",
            published_at=t0 + timedelta(days=1),
            duration_sec=55.0,
        ),
    ]

    res = compute_match_suggestions("test", videos, MatchSuggestionsRequest())
    assert res.unmatched_videos_count == 1
    assert res.suggestions_count == 1

    suggestion = res.suggestions[0]
    assert suggestion.source_video.video_id == "ig_unmatched"
    assert suggestion.candidate_video.video_id == "tt_known"
    assert suggestion.suggested_content_id == "CID-100"
    assert suggestion.requires_human_confirmation is True
    assert suggestion.confidence >= 0.7
    # Source video must NOT be silently mutated
    assert videos[1].content_id is None


def test_views_trend_excludes_maturing_videos_from_slope_and_rolling_median() -> None:
    t0 = datetime(2026, 5, 1, 12, 0, 0, tzinfo=UTC)
    mature_views = [1000, 1500, 2000, 2500, 3000]
    videos = [
        _make_video(
            video_id=f"mature_{i}",
            views=v,
            published_at=t0 + timedelta(days=i * 3),
        )
        for i, v in enumerate(mature_views)
    ]
    # Add two recent maturing (<48h) videos with tiny early views at the right edge
    videos.append(_make_video(video_id="fresh_1", views=50, age_hours=12.0))
    videos.append(_make_video(video_id="fresh_2", views=40, age_hours=6.0))

    res = compute_trends("test", pages=[], videos=videos, metric="views", granularity="video")
    cons = res.consolidated
    # Slope is fitted ONLY on the 5 mature videos (steady +500/step upward trend)
    assert cons.sample_size_n == 5
    assert cons.direction == "up"
    assert cons.slope == 500.0
    # All 7 videos remain in points; maturing points have rolling_median=None
    assert len(cons.points) == 7
    maturing_pts = [pt for pt in cons.points if pt.maturing]
    assert len(maturing_pts) == 2
    assert all(pt.rolling_median is None for pt in maturing_pts)
    assert all(pt.rolling_median is not None for pt in cons.points if not pt.maturing)


def test_overview_median_video_views_matches_cross_platform_mature_median() -> None:
    videos = [
        _make_video(video_id="tt_1", platform="tiktok", content_id="CID-1", views=4000),
        _make_video(video_id="tt_2", platform="tiktok", content_id="CID-2", views=6000),
        _make_video(
            video_id="tt_fresh",
            platform="tiktok",
            content_id="CID-3",
            views=100,
            age_hours=10.0,
        ),
        _make_video(video_id="yt_1", platform="youtube", content_id="CID-1", views=3000),
        _make_video(video_id="yt_2", platform="youtube", content_id="CID-2", views=5000),
        _make_video(
            video_id="yt_fresh",
            platform="youtube",
            content_id="CID-3",
            views=80,
            age_hours=8.0,
        ),
    ]

    overview = compute_overview("test", pages=[], videos=videos)
    cross = compute_cross_platform("test", videos=videos)

    ov_medians = {p.platform: p.median_video_views for p in overview.platforms}
    assert ov_medians["tiktok"] == cross.platform_median_views["tiktok"] == 5000.0
    assert ov_medians["youtube"] == cross.platform_median_views["youtube"] == 4000.0
    assert overview.median_video_views == 4500.0
