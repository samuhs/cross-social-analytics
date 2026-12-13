"""100% synthetic unit tests for CSV/JSON ingestor, PT/EN aliases, and normalizers."""

from __future__ import annotations

import json
from datetime import UTC, datetime

from app.services.ingestor import (
    ingest_content,
    normalize_duration,
    normalize_int,
    normalize_percentage,
    normalize_timestamp,
)


def test_normalizers_handle_pt_br_formats_and_preserve_nulls() -> None:
    warnings = []

    # Durations
    assert normalize_duration("0:56", "duration_sec", 2, warnings) == 56.0
    assert normalize_duration("1:00", "duration_sec", 2, warnings) == 60.0
    assert normalize_duration("01:02:03", "duration_sec", 2, warnings) == 3723.0
    assert normalize_duration("14.26s", "avg_watch_time_sec", 2, warnings) == 14.26
    assert normalize_duration("", "duration_sec", 2, warnings) is None
    assert normalize_duration("30s - 45s", "duration_sec", 2, warnings) is None

    # Percentages (including YouTube Shorts replay > 100%)
    assert normalize_percentage("4.1%", "ctr_pct", 2, warnings) == 4.1
    assert normalize_percentage("26,4%", "completion_rate_pct", 2, warnings) == 26.4
    assert normalize_percentage("135,4%", "retention_3s_pct", 2, warnings) == 135.4
    assert normalize_percentage("", "retention_3s_pct", 2, warnings) is None

    # Signed, thousands-dot, shorthand, and nested dict integers
    assert normalize_int("+1", "followers_gained", 2, warnings) == 1
    assert normalize_int("9.292", "views", 2, warnings) == 9292
    assert normalize_int("9,3 mil", "views", 2, warnings) == 9300
    assert normalize_int("9.3k", "views", 2, warnings) == 9300
    assert normalize_int({"valor": 4200, "origem": "export"}, "views", 2, warnings) == 4200
    assert normalize_int("", "saves", 2, warnings) is None
    assert normalize_int("invalid_num", "saves", 2, warnings) is None

    # Annotated BRT timestamp -> UTC (+3h)
    ts = normalize_timestamp("2026-12-13 ~12:45 BRT", "published_at", 2, warnings)
    assert ts == datetime(2026, 12, 13, 15, 45, 0, tzinfo=UTC)

    # Approximate shorthand & unparseable fields emitted structured warnings
    assert any("9,3 mil" in w.message for w in warnings)
    assert any("invalid_num" in w.message for w in warnings)


def test_ingestor_handles_nested_pt_br_json_with_schema_drift_and_collected_at_fallback() -> None:
    payload = {
        "coletado_em": "2026-12-13 ~15:00 BRT",
        "plataformas": {
            "tiktok": {
                "videos": [
                    {
                        "post_id": "synth_tt_1",
                        "titulo_legenda": "Docker Layers Explained",
                        "publicado_brt": "2026-12-10 ~12:00 BRT",
                        "visualizacoes": "9.292",
                        "curtidas": "540",
                        "comentarios": "32",
                        "compartilhamentos": "88",
                        "duracao_s": "0:56",
                        "tempo_medio_assistido_s": "14.26s",
                        "assistiu_ate_o_fim_pct": "26,4%",
                        "retencao_3s_pct": "74,5%",
                        "seguidores_ganhos": "+12",
                        "salvamentos": "110",
                    }
                ],
                "resumo_semanal": {
                    "data": "2026-12-13",
                    "periodo_dias": 7,
                    "visualizacoes": "19.500",
                    "seguidores_total": "14.200",
                    "seguidores_liquidos": "+180",
                },
            },
            "youtube": {
                "semana_atual": [
                    {
                        "id": "synth_yt_1",
                        "titulo": "Multi-Stage Docker Builds #shorts",
                        "publicado_em": "2026-12-10",
                        "views": "9,3 mil",
                        "likes": 610,
                        "comments": 25,
                        "shares": 44,
                        "duracao": "1:00",
                        "retencao_3s_relativa_pct": "128,5%",
                        "continuou_assistindo_pct": "78,2%",
                        "inscritos_ganhos": "+19",
                        "saves": "",
                    }
                ]
            },
            "instagram": {
                "semana_anterior": [
                    {
                        "shortcode": "synth_ig_1",
                        "legenda_inicio": "Cut Docker image size by 80%",
                        "publicado_utc": "2026-12-11T14:00:00Z",
                        "reproducoes": 3100,
                        "curtidas": 190,
                        "comentarios": 11,
                        "compartilhamentos": 29,
                        "salvamentos": 72,
                        "novos_seguidores": "+4",
                    }
                ]
            },
        },
    }

    res = ingest_content(json.dumps(payload), filename="weekly_export.json")
    assert res.detected_format == "json"
    assert res.errors == []
    assert res.total_rows == 3
    assert len(res.videos) == 3
    assert len(res.pages) == 1

    by_id = {v.video_id: v for v in res.videos}
    tt = by_id["synth_tt_1"]
    assert tt.platform == "tiktok"
    assert tt.views == 9292
    assert tt.duration_sec == 56.0
    assert tt.avg_watch_time_sec == 14.26
    assert tt.completion_rate_pct == 26.4
    assert tt.retention_3s_pct == 74.5
    assert tt.followers_gained == 12
    assert tt.collected_at == datetime(2026, 12, 13, 18, 0, 0, tzinfo=UTC)
    assert tt.stayed_to_watch_pct is None

    yt = by_id["synth_yt_1"]
    assert yt.views == 9300
    assert yt.duration_sec == 60.0
    assert yt.retention_3s_pct == 128.5
    assert yt.stayed_to_watch_pct == 78.2
    assert yt.saves is None

    ig = by_id["synth_ig_1"]
    assert ig.platform == "instagram"
    assert ig.retention_3s_pct is None
    assert ig.completion_rate_pct is None
    assert ig.followers_gained == 4


def test_ingestor_supports_custom_csv_column_mapping_and_default_collected_at() -> None:
    raw_csv = (
        "net,ext_id,headline,posted,v_cnt,l_cnt,c_cnt,s_cnt,len_fmt\n"
        "tiktok,vid_custom_1,Custom CSV Header Video,2026-12-01,2.500,150,12,25,0:45\n"
    )
    mapping = {
        "net": "platform",
        "ext_id": "video_id",
        "headline": "title",
        "posted": "published_at",
        "v_cnt": "views",
        "l_cnt": "likes",
        "c_cnt": "comments",
        "s_cnt": "shares",
        "len_fmt": "duration_sec",
    }
    res = ingest_content(
        raw_csv,
        filename="custom.csv",
        column_mapping=mapping,
        default_collected_at="2026-12-10T12:00:00Z",
    )
    assert res.detected_format == "csv"
    assert res.errors == []
    assert len(res.videos) == 1
    vid = res.videos[0]
    assert vid.views == 2500
    assert vid.duration_sec == 45.0
    assert vid.collected_at == datetime(2026, 12, 10, 12, 0, 0, tzinfo=UTC)
    assert vid.saves is None
