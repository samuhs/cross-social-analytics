"""Unit tests for strict CSV parsing, null semantics, and validation errors."""

from __future__ import annotations

from app.services.csv_parser import parse_pages_csv, parse_videos_csv


def test_pages_csv_preserves_nulls_and_never_coerces_to_zero() -> None:
    csv_text = (
        "date,platform,period_days,views,followers_total,followers_net,likes,comments,"
        "shares,saves,profile_visits,unique_viewers,watch_time_hours,impressions,ctr_pct\n"
        "2026-04-01,youtube,7,12000,9000,150,700,40,80,,,10500,62.5,20000,6.25\n"
        "2026-04-01,instagram,7,8000,6000,-12,400,20,30,110,210,7100,,,\n"
    )
    res = parse_pages_csv(csv_text)
    assert res.errors == []
    assert len(res.rows) == 2

    yt, ig = res.rows
    assert yt.saves is None
    assert yt.profile_visits is None
    assert yt.impressions == 20000
    assert yt.ctr_pct == 6.25

    assert ig.followers_net == -12
    assert ig.watch_time_hours is None
    assert ig.impressions is None
    assert ig.ctr_pct is None
    assert res.null_rates["saves"] == 0.5
    assert res.null_rates["impressions"] == 0.5


def test_videos_csv_allows_replay_retention_over_100_and_computes_maturing() -> None:
    csv_text = (
        "content_id,platform,video_id,title,published_at,collected_at,views,likes,"
        "comments,shares,duration_sec,saves,reposts,followers_gained,unique_viewers,"
        "avg_watch_time_sec,completion_rate_pct,retention_3s_pct,retention_5s_pct,"
        "retention_30s_pct,stayed_to_watch_pct,url\n"
        "CID-1,youtube,yt_1,Replay Short,2026-05-01T12:00:00Z,2026-05-10T12:00:00Z,"
        "5000,300,25,50,35.0,,,40,4200,28.5,52.0,135.4,96.0,45.0,81.0,https://example.com/1\n"
        "CID-2,tiktok,tt_2,Fresh Video,2026-05-10T00:00:00Z,2026-05-10T18:00:00Z,"
        "80,8,1,2,30.0,5,,3,75,14.0,22.0,70.0,55.0,15.0,,\n"
        ",instagram,ig_3,Zero Views Unmatched,2026-05-01,2026-05-05,0,0,0,0,30.0,,,,,,,,,,,\n"
    )
    res = parse_videos_csv(csv_text)
    assert res.errors == []
    assert len(res.rows) == 3

    yt, tt, ig = res.rows
    assert yt.retention_3s_pct == 135.4
    assert yt.saves is None
    assert yt.maturing is False
    assert yt.age_days == 9.0
    assert yt.core_engagement_rate == 7.5
    assert yt.shares_per_1k == 10.0
    assert yt.followers_per_1k == 8.0

    # < 48h old AND views < 100
    assert tt.maturing is True
    assert tt.age_days == 0.75
    assert tt.stayed_to_watch_pct is None
    assert tt.shares_per_1k is None
    assert tt.followers_per_1k is None

    # Empty content_id allowed for assisted matcher; views == 0 -> null engagement
    assert ig.content_id is None
    assert ig.core_engagement_rate is None
    assert ig.retention_3s_pct is None
    assert ig.completion_rate_pct is None
    assert ig.avg_watch_time_sec is None


def test_csv_parser_reports_row_and_column_validation_errors() -> None:
    bad_videos = (
        "content_id,platform,video_id,title,published_at,collected_at,views,likes,comments,shares\n"
        "CID-1,snapchat,v1,Bad Platform,2026-05-01,2026-05-05,500,20,2,3\n"
        "CID-2,tiktok,v2,Bad Date Order,2026-05-10,2026-05-05,500,20,2,3\n"
        "CID-3,youtube,v3,Bad Views,2026-05-01,2026-05-05,not_an_int,20,2,3\n"
        "CID-4,youtube,v4,Valid Row,2026-05-01,2026-05-05,500,20,2,3\n"
    )
    res = parse_videos_csv(bad_videos, file_label="videos.csv")
    assert len(res.rows) == 1
    assert len(res.errors) == 3

    err_map = {(e.row, e.column): e.message for e in res.errors}
    assert (2, "platform") in err_map
    assert (3, "collected_at") in err_map
    assert (4, "views") in err_map


def test_missing_required_columns_reported_at_header_row() -> None:
    res = parse_pages_csv("date,platform,views\n2026-05-01,tiktok,100\n")
    assert res.rows == []
    missing = {e.column for e in res.errors}
    assert missing == {"period_days", "followers_total"}
    assert all(e.row == 1 for e in res.errors)
