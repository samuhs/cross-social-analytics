"""FastAPI integration tests covering v1 + v0.2 endpoints, demo dataset, import, and matcher."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.main import create_app


def _client() -> TestClient:
    return TestClient(create_app(db_path=None))


def test_health_and_datasets_list() -> None:
    client = _client()
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["datasets_loaded"] >= 1

    ds_list = client.get("/api/v1/datasets")
    assert ds_list.status_code == 200
    datasets = ds_list.json()["datasets"]
    demo = next(d for d in datasets if d["dataset_id"] == "demo")
    assert demo["is_demo"] is True
    assert demo["unique_videos"] == 58
    assert demo["raw_observations"] == 58
    assert len(demo["snapshot_dates"]) >= 1
    assert "updated_at" in demo


def test_delete_dataset_protects_demo_and_deletes_uploaded() -> None:
    client = _client()
    assert client.delete("/api/v1/datasets/demo").status_code == 400
    assert client.delete("/api/v1/datasets/nonexistent").status_code == 404

    videos_csv = (
        "content_id,platform,video_id,title,published_at,collected_at,views,likes,comments,shares\n"
        "CID-A,tiktok,v1,Temp Video,2026-05-01,2026-05-05,1200,80,5,15\n"
    )
    up = client.post(
        "/api/v1/datasets/upload",
        files={"videos_csv": ("videos.csv", videos_csv.encode("utf-8"), "text/csv")},
        data={"name": "Disposable"},
    )
    ds_id = up.json()["dataset_id"]
    deleted = client.delete(f"/api/v1/datasets/{ds_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "dataset_id": ds_id}
    assert client.get(f"/api/v1/datasets/{ds_id}/overview").status_code == 404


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
    assert any((item["relative_spread_ratio"] or 0) >= 4.0 for item in cross_json["items"])
    assert any(
        (entry["retention_3s_pct"] or 0) > 100.0
        for item in cross_json["items"]
        for entry in item["entries"]
    )

    trends_vid = client.get("/api/v1/datasets/demo/trends?metric=views&granularity=video")
    assert trends_vid.status_code == 200
    tv_cons = trends_vid.json()["consolidated"]
    assert tv_cons["sample_size_n"] == ov_json["mature_videos"]
    assert tv_cons["sample_size_n"] < ov_json["total_videos"]
    assert len(tv_cons["points"]) == ov_json["total_videos"]
    assert all(
        pt["rolling_median"] is None for pt in tv_cons["points"] if pt["maturing"] is True
    )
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


def test_import_preview_commit_evolution_and_match_confirmations() -> None:
    client = _client()

    week1_json = {
        "coletado_em": "2026-12-03T18:00:00Z",
        "plataformas": {
            "tiktok": {
                "videos": [
                    {
                        "post_id": "tt_w1",
                        "titulo": "Synthetic Caching Deep Dive",
                        "publicado_brt": "2026-12-02 ~12:00 BRT",
                        "visualizacoes": "1.200",
                        "curtidas": "90",
                        "comentarios": "8",
                        "compartilhamentos": "14",
                        "duracao_s": "0:48",
                    }
                ]
            },
            "youtube": {
                "videos": [
                    {
                        "id": "yt_w1",
                        "titulo": "Synthetic Caching Deep Dive Shorts",
                        "publicado_em": "2026-12-02",
                        "views": "2.400",
                        "likes": 180,
                        "comments": 12,
                        "shares": 22,
                        "duracao": "0:49",
                        "retencao_3s_pct": "124,0%",
                    }
                ]
            },
        },
    }

    # Step 1: Preview MUST perform zero DB writes
    before_count = len(client.get("/api/v1/datasets").json()["datasets"])
    prev = client.post(
        "/api/v1/datasets/import/preview",
        files={"file": ("week1.json", json.dumps(week1_json).encode("utf-8"), "application/json")},
    )
    assert prev.status_code == 200
    prev_json = prev.json()
    assert prev_json["detected_format"] == "json"
    assert prev_json["valid_rows"] == 2
    assert len(prev_json["sample_rows"]) == 2
    assert len(client.get("/api/v1/datasets").json()["datasets"]) == before_count

    # Step 2: Commit Week 1 as a new dataset
    c1 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("week1.json", json.dumps(week1_json).encode("utf-8"), "application/json")},
        data={"name": "Weekly Synthetic Import"},
    )
    assert c1.status_code == 200
    c1_json = c1.json()
    ds_id = c1_json["dataset_id"]
    assert c1_json["snapshots_upserted"] == 2
    assert c1_json["unique_videos"] == 2

    # Step 3: Commit Week 2 overlapping snapshot into the SAME dataset_id
    week2_json = {
        "coletado_em": "2026-12-10T18:00:00Z",
        "plataformas": {
            "tiktok": {
                "videos": [
                    {
                        "post_id": "tt_w1",
                        "titulo": "Synthetic Caching Deep Dive",
                        "publicado_brt": "2026-12-02 ~12:00 BRT",
                        "visualizacoes": "6.500",
                        "curtidas": "430",
                        "comentarios": "28",
                        "compartilhamentos": "75",
                        "duracao_s": "0:48",
                    }
                ]
            }
        },
    }
    c2 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("week2.json", json.dumps(week2_json).encode("utf-8"), "application/json")},
        data={"dataset_id": ds_id},
    )
    assert c2.status_code == 200
    c2_json = c2.json()
    assert c2_json["overlap_videos_updated"] == 1
    assert c2_json["unique_videos"] == 2

    # Step 4: Verify deduplicated overview (6500 + 2400 = 8900, never 1200 + 6500 + 2400)
    ov = client.get(f"/api/v1/datasets/{ds_id}/overview").json()
    assert ov["total_videos"] == 2
    assert ov["total_video_views"] == 8900

    # Step 5: Snapshot evolution returns delta_views = 5300 across 7.0 days
    evo = client.get(f"/api/v1/datasets/{ds_id}/snapshots/evolution")
    assert evo.status_code == 200
    evo_json = evo.json()
    assert evo_json["total_tracked_videos"] == 1
    assert evo_json["items"][0]["delta_views"] == 5300
    assert evo_json["items"][0]["delta_days"] == 7.0

    # Step 6: Confirm match -> disappears from suggestions & appears in /matches + /cross-platform
    sug1 = client.post(f"/api/v1/datasets/{ds_id}/match-suggestions").json()
    assert sug1["suggestions_count"] == 1

    conf = client.post(
        f"/api/v1/datasets/{ds_id}/match-confirmations",
        json={
            "confirm": {
                "videos": [
                    {"platform": "tiktok", "video_id": "tt_w1"},
                    {"platform": "youtube", "video_id": "yt_w1"},
                ]
            }
        },
    )
    assert conf.status_code == 200
    assert conf.json()["content_id"] == "CID-001"

    matches_res = client.get(f"/api/v1/datasets/{ds_id}/matches").json()
    assert len(matches_res["confirmed_links"]) == 2

    sug2 = client.post(f"/api/v1/datasets/{ds_id}/match-suggestions").json()
    assert sug2["suggestions_count"] == 0

    cross = client.get(f"/api/v1/datasets/{ds_id}/cross-platform").json()
    assert cross["total_cross_posted"] == 1
    assert cross["items"][0]["content_id"] == "CID-001"


def test_upload_endpoint_and_error_handling() -> None:
    client = _client()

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

    assert client.get("/api/v1/datasets/does-not-exist/overview").status_code == 404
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
