"""Regression tests for v0.2.1 ingestor & SQLite store hardening."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app
from app.services.ingestor import extract_instagram_shortcode, ingest_content
from app.services.store import DatasetStore

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"
SEMANA1_PATH = FIXTURES_DIR / "coletor_semana1.json"
SEMANA2_PATH = FIXTURES_DIR / "coletor_semana2.json"


def _make_client(tmp_path: Path) -> TestClient:
    app = create_app(db_path=tmp_path / "v021_hardening.db")
    return TestClient(app)


def test_coletor_dict_format_resumo_semanal_and_new_aliases() -> None:
    """(a) & (b): videos dict per platform, ignore top-level resumo_semanal, map new aliases."""
    result = ingest_content(
        SEMANA1_PATH.read_text(encoding="utf-8"), filename="coletor_semana1.json"
    )

    assert result.detected_format == "json"
    assert result.errors == []
    assert result.total_rows == 7
    assert len(result.videos) == 7
    assert result.pages == []

    by_key = {(v.platform, v.video_id): v for v in result.videos}

    # (b) TikTok: espectadores_unicos beats espectadores; tempo_medio_assistido mapped
    tt1 = by_key[("tiktok", "tt_synth_001")]
    assert tt1.views == 12400
    assert tt1.unique_viewers == 9120
    assert tt1.avg_watch_time_sec == 24.5

    # (b) YouTube: tempo_assistido_h -> watch_time_hours, publico_espectadores -> audience_viewers
    yt1 = by_key[("youtube", "yt_synth_001")]
    assert yt1.watch_time_hours == 42.5
    assert yt1.audience_viewers == 6850
    assert yt1.avg_watch_time_sec == 27.0

    # Range like "134-135" remains null with warning (out of scope for v0.2.1)
    yt2 = by_key[("youtube", "yt_synth_002")]
    assert yt2.followers_gained is None
    assert any("134-135" in w.message for w in result.warnings)

    # (b) Instagram: contas_engajadas -> engaged_accounts, espectadores -> unique_viewers
    ig1 = by_key[("instagram", "SynthReel01")]
    assert ig1.engaged_accounts == 640
    assert ig1.unique_viewers == 4920


def test_instagram_canonical_shortcode_extraction_and_dedup_across_weeks(tmp_path: Path) -> None:
    """(c): IG numeric post_id in week 1 + shortcode in week 2 sharing URL dedup to 1 video."""
    assert extract_instagram_shortcode("https://www.instagram.com/reel/AbCd_123/") == "AbCd_123"
    assert extract_instagram_shortcode("https://www.instagram.com/p/XyZ-99/?igsh=1") == "XyZ-99"
    assert extract_instagram_shortcode("https://www.instagram.com/tv/TvCode01") == "TvCode01"
    assert extract_instagram_shortcode("https://www.instagram.com/synthlab/") is None

    client = _make_client(tmp_path)

    r1 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("coletor_semana1.json", SEMANA1_PATH.read_bytes(), "application/json")},
        data={"name": "Coletor Semanal Sintetico"},
    )
    assert r1.status_code == 200
    body1 = r1.json()
    ds_id = body1["dataset_id"]
    assert body1["unique_videos"] == 7
    assert body1["snapshots_upserted"] == 7

    r2 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("coletor_semana2.json", SEMANA2_PATH.read_bytes(), "application/json")},
        data={"dataset_id": ds_id},
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["overlap_videos_updated"] == 5
    assert body2["unique_videos"] == 8

    ds_list = client.get("/api/v1/datasets").json()["datasets"]
    ds_meta = next(d for d in ds_list if d["dataset_id"] == ds_id)
    assert ds_meta["unique_videos"] == 8
    assert ds_meta["raw_observations"] == 13

    evo_resp = client.get(f"/api/v1/datasets/{ds_id}/snapshots/evolution")
    assert evo_resp.status_code == 200
    evo = evo_resp.json()
    assert evo["total_tracked_videos"] == 5

    ig_items = [
        item
        for item in evo["items"]
        if item["platform"] == "instagram" and item["video_id"] == "SynthReel01"
    ]
    assert len(ig_items) == 1
    ig_evo = ig_items[0]
    assert ig_evo["snapshot_count"] == 2
    assert ig_evo["prev_views"] == 5800
    assert ig_evo["latest_views"] == 9400
    assert ig_evo["delta_views"] == 3600
    assert ig_evo["delta_days"] == 7.0

    # Ensure numeric post_id "180999000111" never appears as a separate video
    record = client.app.state.store.get(ds_id)
    assert record is not None
    ig_ids = {v.video_id for v in record.videos if v.platform == "instagram"}
    assert ig_ids == {"SynthReel01", "SynthPost02"}


def test_date_only_collected_at_inherits_top_level_or_keeps_utc_midnight() -> None:
    """(d): Date-only collected_at inherits same-day top-level ts/tz, else 00:00:00Z."""
    result = ingest_content(
        SEMANA1_PATH.read_text(encoding="utf-8"), filename="coletor_semana1.json"
    )
    assert result.errors == []

    by_key = {(v.platform, v.video_id): v for v in result.videos}
    # Top-level is "2026-12-03 ~15:00 BRT" -> 2026-12-03T18:00:00Z
    # Row had date-only "2026-12-03" AND same-day published_at 12:00 BRT (15:00Z)
    same_day = by_key[("tiktok", "tt_synth_same_day")]
    assert same_day.collected_at.isoformat() == "2026-12-03T18:00:00+00:00"
    assert same_day.published_at.isoformat() == "2026-12-03T15:00:00+00:00"

    # Standalone date-only collected_at without matching top-level date stays YYYY-MM-DDT00:00:00Z
    standalone = json.dumps(
        {
            "coletado_em": "2026-12-10 ~15:00 BRT",
            "videos": {
                "tiktok": [
                    {
                        "video_id": "tt_old_date_only",
                        "titulo": "Snapshot antigo com data simples",
                        "publicado_em": "2026-12-01T10:00:00Z",
                        "coletado_em": "2026-12-03",
                        "views": 1000,
                        "likes": 50,
                        "comments": 3,
                        "shares": 2,
                    }
                ]
            },
        }
    )
    standalone_res = ingest_content(standalone, filename="standalone.json")
    assert standalone_res.errors == []
    assert len(standalone_res.videos) == 1
    assert standalone_res.videos[0].collected_at.isoformat() == "2026-12-03T00:00:00+00:00"


def test_zero_row_import_preview_warns_and_commit_returns_422(tmp_path: Path) -> None:
    """(e): 0-row JSON warns in preview and returns HTTP 422 on commit with no dataset."""
    client = _make_client(tmp_path)
    empty_payload = json.dumps({"resumo_semanal": {"tiktok": {"views": 1000}}, "unexpected": []})

    before = client.get("/api/v1/datasets").json()["datasets"]
    before_ids = {d["dataset_id"] for d in before}

    preview = client.post(
        "/api/v1/datasets/import/preview",
        files={"file": ("empty_shape.json", empty_payload.encode("utf-8"), "application/json")},
    )
    assert preview.status_code == 200
    preview_body = preview.json()
    assert preview_body["total_rows"] == 0
    assert preview_body["valid_rows"] == 0
    assert len(preview_body["warnings"]) >= 1
    assert any("No valid rows" in w["message"] for w in preview_body["warnings"])

    commit = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("empty_shape.json", empty_payload.encode("utf-8"), "application/json")},
        data={"name": "Should Not Be Created"},
    )
    assert commit.status_code == 422
    assert "No valid rows" in commit.json()["detail"]

    after = client.get("/api/v1/datasets").json()["datasets"]
    assert {d["dataset_id"] for d in after} == before_ids


def test_dynamic_maturing_evaluates_against_dataset_latest_collection(tmp_path: Path) -> None:
    """(f): Week-1-only video exits maturing once week 2 advances max(collected_at)."""
    client = _make_client(tmp_path)

    r1 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("coletor_semana1.json", SEMANA1_PATH.read_bytes(), "application/json")},
        data={"name": "Maturing Test"},
    )
    assert r1.status_code == 200
    ds_id = r1.json()["dataset_id"]

    # After week 1 (2026-12-03T18:00Z), tt_synth_week1_only (pub 2026-12-02T20:00Z) is < 2 days old
    outliers1 = client.get(
        f"/api/v1/datasets/{ds_id}/outliers", params={"platforms": ["tiktok"]}
    ).json()
    maturing_ids_w1 = {v["video_id"] for v in outliers1["excluded_maturing"]}
    assert "tt_synth_week1_only" in maturing_ids_w1

    rec1 = client.app.state.store.get(ds_id)
    assert rec1 is not None
    w1_video = next(v for v in rec1.videos if v.video_id == "tt_synth_week1_only")
    assert w1_video.maturing is True
    assert w1_video.age_days < 2.0

    # Import week 2 (2026-12-10T18:00Z), which does NOT contain tt_synth_week1_only
    r2 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("coletor_semana2.json", SEMANA2_PATH.read_bytes(), "application/json")},
        data={"dataset_id": ds_id},
    )
    assert r2.status_code == 200

    outliers2 = client.get(
        f"/api/v1/datasets/{ds_id}/outliers", params={"platforms": ["tiktok"]}
    ).json()
    maturing_ids_w2 = {v["video_id"] for v in outliers2["excluded_maturing"]}
    assert "tt_synth_week1_only" not in maturing_ids_w2
    assert "tt_synth_week2_new" in maturing_ids_w2

    rec2 = client.app.state.store.get(ds_id)
    assert rec2 is not None
    w1_video_after = next(v for v in rec2.videos if v.video_id == "tt_synth_week1_only")
    assert w1_video_after.maturing is False
    assert w1_video_after.age_days >= 7.0

    # Meanwhile tt_synth_week2_new (pub 2026-12-09T22:00Z) IS maturing relative to 2026-12-10T18:00Z
    w2_new = next(v for v in rec2.videos if v.video_id == "tt_synth_week2_new")
    assert w2_new.maturing is True
    assert w2_new.age_days < 2.0


def test_reimport_coalesce_preserves_existing_non_null_metrics(tmp_path: Path) -> None:
    """(g): Reimporting same snapshot key with nulls preserves existing non-nulls."""
    client = _make_client(tmp_path)

    r1 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("coletor_semana1.json", SEMANA1_PATH.read_bytes(), "application/json")},
        data={"name": "Coalesce Test"},
    )
    assert r1.status_code == 200
    ds_id = r1.json()["dataset_id"]

    # Partial re-import at exact same timestamp with null optional metrics
    partial_payload = json.dumps(
        {
            "coletado_em": "2026-12-03 ~15:00 BRT",
            "videos": {
                "tiktok": [
                    {
                        "video_id": "tt_synth_001",
                        "titulo": "Guia pratico de SQLite local para dashboards",
                        "publicado_em": "2026-12-01T14:00:00-03:00",
                        "coletado_em": "2026-12-03",
                        "views": 12450,
                        "likes": 945,
                        "comments": 52,
                        "shares": 118,
                        "saves": None,
                        "retencao_3s_pct": None,
                        "tempo_medio_assistido": None,
                        "espectadores_unicos": None,
                    }
                ],
                "youtube": [
                    {
                        "video_id": "yt_synth_001",
                        "titulo": "Guia pratico de SQLite local para dashboards #shorts",
                        "publicado_brt": "2026-12-01 14:30 BRT",
                        "views": 8410,
                        "likes": 621,
                        "comments": 31,
                        "shares": 44,
                        "tempo_assistido_h": None,
                        "publico_espectadores": None,
                    }
                ],
            },
        }
    )

    r2 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("partial.json", partial_payload.encode("utf-8"), "application/json")},
        data={"dataset_id": ds_id},
    )
    assert r2.status_code == 200

    rec = client.app.state.store.get(ds_id)
    assert rec is not None
    by_key = {(v.platform, v.video_id): v for v in rec.videos}

    tt1 = by_key[("tiktok", "tt_synth_001")]
    assert tt1.views == 12450  # non-null value updated
    assert tt1.saves == 240  # preserved via COALESCE
    assert tt1.retention_3s_pct == 68.2  # preserved via COALESCE
    assert tt1.avg_watch_time_sec == 24.5  # preserved via COALESCE
    assert tt1.unique_viewers == 9120  # preserved via COALESCE

    yt1 = by_key[("youtube", "yt_synth_001")]
    assert yt1.views == 8410
    assert yt1.watch_time_hours == 42.5  # preserved via COALESCE
    assert yt1.audience_viewers == 6850  # preserved via COALESCE


def test_confirm_match_rejects_nonexistent_video_ids_with_422(tmp_path: Path) -> None:
    """(h): POST /match-confirmations returns 422 for absent (platform, video_id)."""
    client = _make_client(tmp_path)

    r1 = client.post(
        "/api/v1/datasets/import/commit",
        files={"file": ("coletor_semana1.json", SEMANA1_PATH.read_bytes(), "application/json")},
        data={"name": "Matcher Validation Test"},
    )
    assert r1.status_code == 200
    ds_id = r1.json()["dataset_id"]

    bad_resp = client.post(
        f"/api/v1/datasets/{ds_id}/match-confirmations",
        json={
            "confirm": {
                "content_id": None,
                "videos": [
                    {"platform": "tiktok", "video_id": "tt_synth_001"},
                    {"platform": "instagram", "video_id": "DOES_NOT_EXIST"},
                ],
            }
        },
    )
    assert bad_resp.status_code == 422
    assert "instagram:DOES_NOT_EXIST" in bad_resp.json()["detail"]

    # Confirming existing videos still succeeds
    ok_resp = client.post(
        f"/api/v1/datasets/{ds_id}/match-confirmations",
        json={
            "confirm": {
                "content_id": None,
                "videos": [
                    {"platform": "tiktok", "video_id": "tt_synth_001"},
                    {"platform": "instagram", "video_id": "SynthReel01"},
                ],
            }
        },
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["action"] == "confirm"


def test_idempotent_sqlite_migration_adds_v021_columns(tmp_path: Path) -> None:
    """Existing v0.2 SQLite DB without v0.2.1 columns migrates cleanly and idempotently."""
    db_file = tmp_path / "legacy_v02.db"
    conn = sqlite3.connect(str(db_file))
    conn.executescript(
        """
        CREATE TABLE datasets (
            dataset_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            is_demo INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE video_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            dataset_id TEXT NOT NULL,
            content_id TEXT,
            platform TEXT NOT NULL,
            video_id TEXT NOT NULL,
            title TEXT NOT NULL,
            published_at TEXT NOT NULL,
            collected_at TEXT NOT NULL,
            views INTEGER NOT NULL,
            likes INTEGER NOT NULL,
            comments INTEGER NOT NULL,
            shares INTEGER NOT NULL,
            duration_sec REAL,
            saves INTEGER,
            reposts INTEGER,
            followers_gained INTEGER,
            unique_viewers INTEGER,
            avg_watch_time_sec REAL,
            completion_rate_pct REAL,
            retention_3s_pct REAL,
            retention_5s_pct REAL,
            retention_30s_pct REAL,
            stayed_to_watch_pct REAL,
            url TEXT,
            UNIQUE(dataset_id, platform, video_id, collected_at)
        );
        """
    )
    conn.commit()
    conn.close()

    # Initialize DatasetStore twice to verify idempotency
    DatasetStore(db_path=db_file)
    DatasetStore(db_path=db_file)

    conn = sqlite3.connect(str(db_file))
    cols = {row[1] for row in conn.execute("PRAGMA table_info(video_snapshots)").fetchall()}
    conn.close()
    assert {"watch_time_hours", "audience_viewers", "engaged_accounts"}.issubset(cols)
