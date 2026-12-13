"""100% synthetic tests for SQLite persistence, multi-snapshot dedup, and matcher links."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from app.models.schemas import MatchSuggestionsRequest, VideoRef, VideoRow
from app.services.analytics import compute_match_suggestions, compute_overview
from app.services.csv_parser import compute_video_derived_fields
from app.services.store import DatasetStore


def _vid(
    *,
    platform: str,
    video_id: str,
    title: str,
    published_at: datetime,
    collected_at: datetime,
    views: int,
    likes: int = 100,
    comments: int = 10,
    shares: int = 20,
    content_id: str | None = None,
    duration_sec: float | None = 45.0,
) -> VideoRow:
    derived = compute_video_derived_fields(
        views=views,
        likes=likes,
        comments=comments,
        shares=shares,
        followers_gained=None,
        published_at=published_at,
        collected_at=collected_at,
    )
    return VideoRow(
        content_id=content_id,
        platform=platform,  # type: ignore[arg-type]
        video_id=video_id,
        title=title,
        published_at=published_at,
        collected_at=collected_at,
        views=views,
        likes=likes,
        comments=comments,
        shares=shares,
        duration_sec=duration_sec,
        **derived,
    )


def test_sqlite_persistence_survives_restart_and_deduplicates_overlapping_snapshots(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "analytics.db"
    pub = datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC)
    week1 = datetime(2026, 12, 2, 12, 0, 0, tzinfo=UTC)  # age = 1d -> maturing=True
    week2 = datetime(2026, 12, 9, 12, 0, 0, tzinfo=UTC)  # age = 8d -> maturing=False

    store1 = DatasetStore(db_path=db_file)
    rec = store1.create(
        pages=[],
        videos=[
            _vid(
                platform="tiktok",
                video_id="tt_overlap_1",
                title="Synthetic Topic Alpha",
                published_at=pub,
                collected_at=week1,
                views=1000,
            )
        ],
        name="Two-Week Synthetic Test",
    )
    ds_id = rec.dataset_id

    # Upsert week 2 snapshot for the SAME (platform, video_id)
    updated_rec, stats = store1.upsert_into_dataset(
        ds_id,
        pages=[],
        videos=[
            _vid(
                platform="tiktok",
                video_id="tt_overlap_1",
                title="Synthetic Topic Alpha",
                published_at=pub,
                collected_at=week2,
                views=5200,
            ),
            _vid(
                platform="youtube",
                video_id="yt_alpha_1",
                title="Synthetic Topic Alpha Shorts",
                published_at=pub,
                collected_at=week2,
                views=4100,
            ),
        ],
    )
    assert updated_rec is not None and stats is not None
    assert stats.overlap_videos_updated == 1
    assert stats.unique_videos == 2

    # Confirm match and reject another pair, then simulate full store restart
    cid, links = store1.confirm_match(
        ds_id,
        videos=[
            VideoRef(platform="tiktok", video_id="tt_overlap_1"),
            VideoRef(platform="youtube", video_id="yt_alpha_1"),
        ],
    ) or ("", [])
    assert cid == "CID-001"
    assert len(links) == 2

    rej = store1.reject_match(
        ds_id,
        VideoRef(platform="instagram", video_id="ig_x"),
        VideoRef(platform="tiktok", video_id="tt_y"),
    )
    assert rej is not None

    # Re-open a brand new DatasetStore instance pointing at the same SQLite file
    store2 = DatasetStore(db_path=db_file)
    reloaded = store2.get(ds_id)
    assert reloaded is not None
    assert reloaded.raw_observations == 3
    assert len(reloaded.videos) == 2  # deduplicated by (platform, video_id)
    assert reloaded.snapshot_dates == ["2026-12-02", "2026-12-09"]

    # Overview MUST use strictly latest snapshot (5200 + 4100 = 9300, NEVER 1000 + 5200 + 4100)
    ov = compute_overview(ds_id, reloaded.pages, reloaded.videos)
    assert ov.total_videos == 2
    assert ov.total_video_views == 9300
    assert ov.maturing_videos == 0  # week 2 snapshot is 8d old -> mature!

    # Persisted content_links overlaid automatically across restarts
    assert all(v.content_id == "CID-001" for v in reloaded.videos)

    # Evolution endpoint reports exact delta_views and delta_days for overlapping video
    evo = store2.get_snapshot_evolution(ds_id)
    assert evo is not None
    assert evo.total_tracked_videos == 1
    item = evo.items[0]
    assert item.video_id == "tt_overlap_1"
    assert item.content_id == "CID-001"
    assert item.snapshot_count == 2
    assert item.prev_views == 1000
    assert item.latest_views == 5200
    assert item.delta_views == 4200
    assert item.delta_days == 7.0
    assert len(item.history) == 2

    # Persisted rejections survive restart & exclude candidates regardless of pair ordering
    rejected_keys = store2.get_rejected_pair_keys(ds_id)
    assert ("instagram:ig_x", "tiktok:tt_y") in rejected_keys


def test_persisted_confirmations_and_rejections_filter_match_suggestions(tmp_path: Path) -> None:
    db_file = tmp_path / "matcher.db"
    pub = datetime(2026, 12, 5, 12, 0, 0, tzinfo=UTC)
    col = datetime(2026, 12, 10, 12, 0, 0, tzinfo=UTC)

    store = DatasetStore(db_path=db_file)
    rec = store.create(
        pages=[],
        videos=[
            _vid(
                platform="tiktok",
                video_id="tt_1",
                title="FastAPI SQLite Persistence Guide",
                published_at=pub,
                collected_at=col,
                views=3000,
                duration_sec=45.0,
            ),
            _vid(
                platform="youtube",
                video_id="yt_1",
                title="FastAPI SQLite Persistence Guide Shorts",
                published_at=pub,
                collected_at=col,
                views=2800,
                duration_sec=45.0,
            ),
            _vid(
                platform="instagram",
                video_id="ig_1",
                title="FastAPI SQLite Persistence Guide Reel",
                published_at=pub,
                collected_at=col,
                views=1900,
                duration_sec=46.0,
            ),
        ],
        name="Matcher Test",
    )
    ds_id = rec.dataset_id

    initial = compute_match_suggestions(
        ds_id,
        rec.videos,
        MatchSuggestionsRequest(),
        rejected_pairs=store.get_rejected_pair_keys(ds_id),
    )
    assert initial.suggestions_count == 3

    # Reject (tiktok:tt_1, instagram:ig_1)
    store.reject_match(
        ds_id,
        VideoRef(platform="tiktok", video_id="tt_1"),
        VideoRef(platform="instagram", video_id="ig_1"),
    )
    after_reject = compute_match_suggestions(
        ds_id,
        store.get(ds_id).videos,  # type: ignore[union-attr]
        MatchSuggestionsRequest(),
        rejected_pairs=store.get_rejected_pair_keys(ds_id),
    )
    assert after_reject.suggestions_count == 2

    # Confirm (tiktok:tt_1, youtube:yt_1) -> both now have content_id, leaving only ig_1 unmatched
    store.confirm_match(
        ds_id,
        videos=[
            VideoRef(platform="tiktok", video_id="tt_1"),
            VideoRef(platform="youtube", video_id="yt_1"),
        ],
        content_id="CID-SQLITE",
    )
    reloaded = store.get(ds_id)
    assert reloaded is not None
    after_confirm = compute_match_suggestions(
        ds_id,
        reloaded.videos,
        MatchSuggestionsRequest(),
        rejected_pairs=store.get_rejected_pair_keys(ds_id),
    )
    # Only ig_1 -> yt_1 remains (tt_1 <-> ig_1 was rejected, tt_1 <-> yt_1 is confirmed)
    assert after_confirm.unmatched_videos_count == 1
    assert after_confirm.suggestions_count == 1
    assert after_confirm.suggestions[0].candidate_video.video_id == "yt_1"
    assert after_confirm.suggestions[0].suggested_content_id == "CID-SQLITE"
