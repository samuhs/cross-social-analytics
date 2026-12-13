"""FastAPI integration tests covering all v1 endpoints, demo dataset, uploads, and CORS."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app


def _client() -> TestClient:
    return TestClient(create_app())


def test_health_and_datasets_list() -> None:
    client = _client()
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["datasets_loaded"] >= 1

    ds_list = client.get("/api/v1/datasets")
    assert ds_list.status_code == 200
    ids = [d["dataset_id"] for d in ds_list.json()["datasets"]]
    assert "demo" in ids


def test_templates_downloadable() -> None:
    client = _client()
    pages_res = client.get("/api/v1/templates/pages")
    assert pages_res.status_code == 200
    assert "text/csv" in pages_res.headers["content-type"]
    assert "pages_template.csv" in pages_res.headers["content-disposition"]
    assert pages_res.text.startswith("date,platform,period_days,views,followers_total")

    videos_res = client.get("/api/v1/templates/videos")
    assert videos_res.status_code == 200
    assert "text/csv" in videos_res.headers["content-type"]
    assert "videos_template.csv" in videos_res.headers["content-disposition"]
    assert "retention_3s_pct" in videos_res.text


def test_demo_analytics_endpoints_end_to_end() -> None:
    client = _client()

    overview = client.get("/api/v1/datasets/demo/overview")
    assert overview.status_code == 200
    ov_json = overview.json()
    assert ov_json["total_page_snapshots"] == 36
    assert ov_json["total_videos"] == 58
    assert ov_json["maturing_videos"] >= 1
    assert ov_json["null_rates"]["videos"]["stayed_to_watch_pct"] > 0

    cross = client.get("/api/v1/datasets/demo/cross-platform?min_platforms=2")
    assert cross.status_code == 200
    cross_json = cross.json()
    assert cross_json["total_cross_posted"] == 20
    # Verify strong cross-platform divergence (>= 4x) exists in demo data
    assert any((item["relative_spread_ratio"] or 0) >= 4.0 for item in cross_json["items"])
    # Verify replay retention > 100% survived ingestion
    assert any(
        (entry["retention_3s_pct"] or 0) > 100.0
        for item in cross_json["items"]
        for entry in item["entries"]
    )

    trends_vid = client.get("/api/v1/datasets/demo/trends?metric=views&granularity=video")
    assert trends_vid.status_code == 200
    tv_cons = trends_vid.json()["consolidated"]
    # Only mature videos fit the cumulative views trend; all 58 appear in points
    assert tv_cons["sample_size_n"] == ov_json["mature_videos"]
    assert tv_cons["sample_size_n"] < ov_json["total_videos"]
    assert len(tv_cons["points"]) == ov_json["total_videos"]
    assert all(
        pt["rolling_median"] is None for pt in tv_cons["points"] if pt["maturing"] is True
    )
    # Overview per-platform medians match cross-platform mature medians
    ov_plat_medians = {p["platform"]: p["median_video_views"] for p in ov_json["platforms"]}
    assert ov_plat_medians == cross_json["platform_median_views"]

    trends_page = client.get(
        "/api/v1/datasets/demo/trends?metric=views&granularity=page&platforms=tiktok,youtube"
    )
    assert trends_page.status_code == 200
    tp_json = trends_page.json()
    assert tp_json["consolidated"]["direction"] in ("up", "flat", "down")
    assert len(tp_json["by_platform"]) == 2

    outliers = client.get("/api/v1/datasets/demo/outliers")
    assert outliers.status_code == 200
    out_json = outliers.json()
    assert len(out_json["outliers"]) >= 1
    assert len(out_json["excluded_maturing"]) >= 1
    assert all(e["maturing"] is True for e in out_json["excluded_maturing"])

    insights = client.get("/api/v1/datasets/demo/insights")
    assert insights.status_code == 200
    ins_json = insights.json()
    insight_types = {ins["type"] for ins in ins_json["insights"]}
    assert {"platform_affinity", "hook_vs_depth", "top_conversion"} <= insight_types
    assert all(ins["sample_size_n"] > 0 for ins in ins_json["insights"])

    matches = client.post("/api/v1/datasets/demo/match-suggestions")
    assert matches.status_code == 200
    m_json = matches.json()
    assert m_json["unmatched_videos_count"] == 2
    assert m_json["suggestions_count"] >= 1
    assert all(s["requires_human_confirmation"] is True for s in m_json["suggestions"])


def test_upload_endpoint_and_error_handling() -> None:
    client = _client()

    # Empty upload rejected
    empty_res = client.post("/api/v1/datasets/upload")
    assert empty_res.status_code == 400

    videos_csv = (
        "content_id,platform,video_id,title,published_at,collected_at,views,likes,comments,shares\n"
        "CID-A,tiktok,v1,Alpha,2026-05-01,2026-05-05,1200,80,5,15\n"
        "CID-A,youtube,v2,Alpha YT,2026-05-02,2026-05-05,900,55,4,10\n"
        "CID-B,invalid_plat,v3,Broken,2026-05-02,2026-05-05,900,55,4,10\n"
    )
    upload = client.post(
        "/api/v1/datasets/upload",
        files={"videos_csv": ("videos.csv", videos_csv.encode("utf-8"), "text/csv")},
        data={"name": "Upload Test"},
    )
    assert upload.status_code == 200
    up_json = upload.json()
    assert up_json["videos_row_count"] == 2
    assert len(up_json["validation_errors"]) == 1
    assert up_json["validation_errors"][0]["row"] == 4
    assert up_json["validation_errors"][0]["column"] == "platform"

    ds_id = up_json["dataset_id"]
    ov = client.get(f"/api/v1/datasets/{ds_id}/overview")
    assert ov.status_code == 200
    assert ov.json()["total_videos"] == 2

    # Unknown dataset -> 404
    assert client.get("/api/v1/datasets/does-not-exist/overview").status_code == 404
    # Invalid metric -> 400
    assert client.get(f"/api/v1/datasets/{ds_id}/trends?metric=bogus").status_code == 400


def test_cors_headers_enabled_for_localhost() -> None:
    client = _client()
    res = client.options(
        "/api/v1/datasets",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"
