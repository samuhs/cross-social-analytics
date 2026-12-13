"""Generic CSV & JSON ingestor with PT/EN alias mapping and null-safe value normalizers."""

from __future__ import annotations

import csv
import io
import json
import math
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Any, Literal

from pydantic import ValidationError

from app.models.schemas import (
    ImportWarningItem,
    PageRow,
    Platform,
    ValidationErrorItem,
    VideoRow,
)
from app.services.csv_parser import (
    VIDEOS_ALL_COLUMNS,
    VIDEOS_REQUIRED_COLUMNS,
    compute_video_derived_fields,
    parse_pages_csv,
)

CANONICAL_VIDEO_FIELDS = set(VIDEOS_ALL_COLUMNS)

VIDEO_ALIAS_MAP: dict[str, str] = {
    # content_id
    "content_id": "content_id",
    "conteudo_id": "content_id",
    # platform
    "platform": "platform",
    "plataforma": "platform",
    "rede": "platform",
    # video_id
    "video_id": "video_id",
    "post_id": "video_id",
    "shortcode": "video_id",
    "id": "video_id",
    # title
    "title": "title",
    "titulo": "title",
    "titulo_legenda": "title",
    "legenda_inicio": "title",
    "legenda": "title",
    "caption": "title",
    # published_at
    "published_at": "published_at",
    "publicado_em": "published_at",
    "publicado_brt": "published_at",
    "publicado_utc": "published_at",
    "date": "published_at",
    # collected_at
    "collected_at": "collected_at",
    "coletado_em": "collected_at",
    "data_coleta": "collected_at",
    # views & engagements
    "views": "views",
    "visualizacoes": "views",
    "reproducoes": "views",
    "plays": "views",
    "likes": "likes",
    "curtidas": "likes",
    "comments": "comments",
    "comentarios": "comments",
    "shares": "shares",
    "compartilhamentos": "shares",
    "saves": "saves",
    "salvamentos": "saves",
    "reposts": "reposts",
    "republicacoes": "reposts",
    # followers & reach
    "followers_gained": "followers_gained",
    "seguidores_ganhos": "followers_gained",
    "inscritos_ganhos": "followers_gained",
    "novos_seguidores": "followers_gained",
    "unique_viewers": "unique_viewers",
    "espectadores_unicos": "unique_viewers",
    "espectadores": "unique_viewers",
    "alcance": "unique_viewers",
    "reach": "unique_viewers",
    "audience_viewers": "audience_viewers",
    "publico_espectadores": "audience_viewers",
    "engaged_accounts": "engaged_accounts",
    "contas_engajadas": "engaged_accounts",
    # duration & retention
    "duration_sec": "duration_sec",
    "duracao_s": "duration_sec",
    "duracao": "duration_sec",
    "duration": "duration_sec",
    "avg_watch_time_sec": "avg_watch_time_sec",
    "tempo_medio_assistido_s": "avg_watch_time_sec",
    "tempo_medio_assistido": "avg_watch_time_sec",
    "tempo_medio": "avg_watch_time_sec",
    "watch_time_hours": "watch_time_hours",
    "tempo_assistido_h": "watch_time_hours",
    "tempo_assistido_horas": "watch_time_hours",
    "completion_rate_pct": "completion_rate_pct",
    "assistiu_ate_o_fim_pct": "completion_rate_pct",
    "porcentagem_media_vista_pct": "completion_rate_pct",
    "retention_3s_pct": "retention_3s_pct",
    "retencao_3s_pct": "retention_3s_pct",
    "retencao_3s_relativa_pct": "retention_3s_pct",
    "retencao_3s": "retention_3s_pct",
    "retention_5s_pct": "retention_5s_pct",
    "retencao_5s_pct": "retention_5s_pct",
    "retencao_5s_relativa_pct": "retention_5s_pct",
    "retencao_5s": "retention_5s_pct",
    "retention_30s_pct": "retention_30s_pct",
    "retencao_30s_pct": "retention_30s_pct",
    "retencao_30s_relativa_pct": "retention_30s_pct",
    "retencao_30s": "retention_30s_pct",
    "stayed_to_watch_pct": "stayed_to_watch_pct",
    "continuou_assistindo_pct": "stayed_to_watch_pct",
    # url
    "url": "url",
    "link": "url",
    "permalink": "url",
}

PLATFORM_ALIASES: dict[str, Platform] = {
    "tiktok": "tiktok",
    "tik_tok": "tiktok",
    "tt": "tiktok",
    "youtube": "youtube",
    "youtube_shorts": "youtube",
    "yt": "youtube",
    "yt_shorts": "youtube",
    "instagram": "instagram",
    "instagram_reels": "instagram",
    "ig": "instagram",
    "ig_reels": "instagram",
}

TZ_OFFSETS: dict[str, timezone] = {
    "UTC": UTC,
    "GMT": UTC,
    "Z": UTC,
    "BRT": timezone(timedelta(hours=-3)),
    "BRST": timezone(timedelta(hours=-2)),
    "EST": timezone(timedelta(hours=-5)),
    "EDT": timezone(timedelta(hours=-4)),
    "PST": timezone(timedelta(hours=-8)),
    "PDT": timezone(timedelta(hours=-7)),
}

INT_VIDEO_FIELDS = {
    "views",
    "likes",
    "comments",
    "shares",
    "saves",
    "reposts",
    "followers_gained",
    "unique_viewers",
    "audience_viewers",
    "engaged_accounts",
}
DURATION_VIDEO_FIELDS = {"duration_sec", "avg_watch_time_sec"}
HOURS_VIDEO_FIELDS = {"watch_time_hours"}
PCT_VIDEO_FIELDS = {
    "completion_rate_pct",
    "retention_3s_pct",
    "retention_5s_pct",
    "retention_30s_pct",
    "stayed_to_watch_pct",
}

# Higher number wins when multiple source columns map to the same canonical field
ALIAS_PRIORITY: dict[str, int] = {
    "unique_viewers": 30,
    "espectadores_unicos": 25,
    "espectadores": 15,
    "alcance": 10,
    "reach": 10,
    "shortcode": 25,
    "video_id": 20,
    "post_id": 15,
    "id": 10,
}

_IG_URL_SHORTCODE_RE = re.compile(r"/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)(?:/|\?|$)")
_DATE_ONLY_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})$")


def extract_instagram_shortcode(url: str | None) -> str | None:
    if not url:
        return None
    match = _IG_URL_SHORTCODE_RE.search(url.strip())
    return match.group(1) if match else None


def _parse_date_only(raw: Any) -> date | None:
    if not isinstance(raw, str):
        return None
    match = _DATE_ONLY_RE.match(raw.strip())
    if not match:
        return None
    try:
        return date.fromisoformat(match.group(1))
    except ValueError:
        return None


def _extract_leading_date(raw: str | None) -> date | None:
    if not raw:
        return None
    match = re.match(r"^\s*(\d{4}-\d{2}-\d{2})\b", raw)
    if not match:
        return None
    try:
        return date.fromisoformat(match.group(1))
    except ValueError:
        return None


def normalize_hours(
    raw: Any,
    col: str,
    row_num: int,
    warnings: list[ImportWarningItem],
) -> float | None:
    val = _unwrap_dict_value(raw)
    if _is_empty(val):
        return None
    if isinstance(val, bool):
        warnings.append(
            ImportWarningItem(row=row_num, column=col, message=f"Unexpected boolean '{val}'")
        )
        return None
    if isinstance(val, int | float):
        if not math.isfinite(float(val)):
            return None
        return round(float(val), 4)
    text = str(val).strip()
    match = re.match(
        r"^(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas|hours?)?$",
        text,
        flags=re.IGNORECASE,
    )
    if match:
        return round(float(match.group(1).replace(",", ".")), 4)
    warnings.append(
        ImportWarningItem(
            row=row_num,
            column=col,
            message=f"Unparseable hours value '{text}' preserved as null",
        )
    )
    return None


@dataclass
class IngestResult:
    detected_format: Literal["csv", "json"]
    source_columns: list[str]
    inferred_mapping: dict[str, str]
    videos: list[VideoRow]
    pages: list[PageRow]
    total_rows: int
    pages_total_rows: int
    null_counts: dict[str, int]
    warnings: list[ImportWarningItem] = field(default_factory=list)
    errors: list[ValidationErrorItem] = field(default_factory=list)


def normalize_key(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name.strip().lower())
    ascii_only = decomposed.encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r"[^a-z0-9]+", "_", ascii_only)
    return cleaned.strip("_")


def normalize_platform(raw: Any) -> Platform | None:
    if raw is None:
        return None
    key = normalize_key(str(raw))
    return PLATFORM_ALIASES.get(key)


def _is_empty(val: Any) -> bool:
    if val is None:
        return True
    if isinstance(val, str):
        stripped = val.strip()
        return stripped == "" or stripped.lower() in {"null", "none", "nan", "n/a", "na", "-", "—"}
    return isinstance(val, float) and math.isnan(val)


def _unwrap_dict_value(val: Any) -> Any:
    if not isinstance(val, dict):
        return val
    for preferred in ("valor", "value", "total", "count", "raw", "pct", "segundos", "seconds"):
        if preferred in val and not _is_empty(val[preferred]):
            return val[preferred]
    for item in val.values():
        if isinstance(item, int | float) and not isinstance(item, bool):
            return item
    return None


def normalize_int(
    raw: Any,
    col: str,
    row_num: int,
    warnings: list[ImportWarningItem],
) -> int | None:
    val = _unwrap_dict_value(raw)
    if _is_empty(val):
        return None
    if isinstance(val, bool):
        warnings.append(
            ImportWarningItem(row=row_num, column=col, message=f"Unexpected boolean value '{val}'")
        )
        return None
    if isinstance(val, int):
        return val
    if isinstance(val, float):
        if not math.isfinite(val):
            warnings.append(
                ImportWarningItem(row=row_num, column=col, message=f"Non-finite number '{val}'")
            )
            return None
        return round(val)

    text = str(val).strip()

    # Shorthand magnitudes: "9,3 mil", "9.3k", "1,2 mi", "1.2M"
    mag_match = re.match(
        r"^([+-]?\d+(?:[.,]\d+)?)\s*(mil|k|mi|m)\b",
        text,
        flags=re.IGNORECASE,
    )
    if mag_match:
        num = float(mag_match.group(1).replace(",", "."))
        unit = mag_match.group(2).lower()
        mult = 1_000 if unit in ("mil", "k") else 1_000_000
        approx = round(num * mult)
        warnings.append(
            ImportWarningItem(
                row=row_num,
                column=col,
                message=f"Approximate shorthand '{text}' normalized to {approx}",
            )
        )
        return approx

    # Signed or plain integer
    if re.match(r"^[+-]?\d+$", text):
        return int(text)

    # Thousands separator with dot (PT-BR/EU: "9.292", "+1.234.567")
    if re.match(r"^[+-]?\d{1,3}(?:\.\d{3})+$", text):
        return int(text.replace(".", ""))

    # Thousands separator with comma (EN: "9,292", "1,234,567")
    if re.match(r"^[+-]?\d{1,3}(?:,\d{3})+$", text):
        return int(text.replace(",", ""))

    warnings.append(
        ImportWarningItem(
            row=row_num,
            column=col,
            message=f"Unparseable integer '{text}' preserved as null",
        )
    )
    return None


def normalize_percentage(
    raw: Any,
    col: str,
    row_num: int,
    warnings: list[ImportWarningItem],
) -> float | None:
    val = _unwrap_dict_value(raw)
    if _is_empty(val):
        return None
    if isinstance(val, bool):
        warnings.append(
            ImportWarningItem(row=row_num, column=col, message=f"Unexpected boolean '{val}'")
        )
        return None
    if isinstance(val, int | float):
        if not math.isfinite(float(val)):
            return None
        return round(float(val), 4)

    text = str(val).strip()
    cleaned = text.replace("%", "").replace(" ", "").replace(",", ".")
    match = re.match(r"^[+-]?\d+(?:\.\d+)?$", cleaned)
    if match:
        return round(float(cleaned), 4)

    # Extract unambiguous single percent number from annotated strings like "135,4% (replay)"
    found = re.findall(r"[+-]?\d+(?:[.,]\d+)?\s*%", text)
    if len(found) == 1:
        num = float(found[0].replace("%", "").replace(" ", "").replace(",", "."))
        return round(num, 4)

    warnings.append(
        ImportWarningItem(
            row=row_num,
            column=col,
            message=f"Unparseable percentage '{text}' preserved as null",
        )
    )
    return None


def normalize_duration(
    raw: Any,
    col: str,
    row_num: int,
    warnings: list[ImportWarningItem],
) -> float | None:
    val = _unwrap_dict_value(raw)
    if _is_empty(val):
        return None
    if isinstance(val, bool):
        warnings.append(
            ImportWarningItem(row=row_num, column=col, message=f"Unexpected boolean '{val}'")
        )
        return None
    if isinstance(val, int | float):
        if not math.isfinite(float(val)):
            return None
        return round(float(val), 4)

    text = str(val).strip()

    # HH:MM:SS or MM:SS (e.g., "0:56", "1:00", "01:02:03")
    hms = re.match(r"^(\d+):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$", text)
    if hms:
        hours = int(hms.group(1))
        mins = int(hms.group(2))
        secs = float(hms.group(3).replace(",", "."))
        return round(hours * 3600 + mins * 60 + secs, 4)

    ms = re.match(r"^(\d+):(\d{1,2}(?:[.,]\d+)?)$", text)
    if ms:
        mins = int(ms.group(1))
        secs = float(ms.group(2).replace(",", "."))
        return round(mins * 60 + secs, 4)

    # Seconds string: "14.26s", "14,26 s", "42 seg", "42.5"
    sec_match = re.match(
        r"^~?\s*(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|seg|segundos)?$",
        text,
        flags=re.IGNORECASE,
    )
    if sec_match:
        return round(float(sec_match.group(1).replace(",", ".")), 4)

    # Annotated string with single numeric duration token (e.g. "~14.26s avg")
    numbers = re.findall(r"\d+(?:[.,]\d+)?", text)
    if len(numbers) == 1:
        parsed = round(float(numbers[0].replace(",", ".")), 4)
        warnings.append(
            ImportWarningItem(
                row=row_num,
                column=col,
                message=f"Extracted duration {parsed}s from annotated string '{text}'",
            )
        )
        return parsed

    warnings.append(
        ImportWarningItem(
            row=row_num,
            column=col,
            message=f"Ambiguous or unparseable duration '{text}' preserved as null",
        )
    )
    return None


def normalize_timestamp(
    raw: Any,
    col: str,
    row_num: int,
    warnings: list[ImportWarningItem],
) -> datetime | None:
    if _is_empty(raw):
        return None
    if isinstance(raw, datetime):
        dt = raw if raw.tzinfo is not None else raw.replace(tzinfo=UTC)
        return dt.astimezone(UTC)

    text = str(raw).strip()
    iso_candidate = text.replace("Z", "+00:00")
    try:
        if len(iso_candidate) == 10 and re.match(r"^\d{4}-\d{2}-\d{2}$", iso_candidate):
            parsed_d = date.fromisoformat(iso_candidate)
            return datetime(parsed_d.year, parsed_d.month, parsed_d.day, tzinfo=UTC)
        dt = datetime.fromisoformat(iso_candidate)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return dt.astimezone(UTC)
    except ValueError:
        pass

    # Annotated timestamps like "2026-12-13 ~12:45 BRT" or "2026-12-13 12h45 BRT"
    ann = re.match(
        r"^(\d{4}-\d{2}-\d{2})(?:\s*(?:[T~]|as|às|at)?\s*~?\s*(\d{1,2})[:h](\d{2})(?::(\d{2}))?)?\s*([A-Za-z]+)?",
        text,
        flags=re.IGNORECASE,
    )
    if ann:
        base_d = date.fromisoformat(ann.group(1))
        hour = int(ann.group(2)) if ann.group(2) else 0
        minute = int(ann.group(3)) if ann.group(3) else 0
        second = int(ann.group(4)) if ann.group(4) else 0
        tz_token = (ann.group(5) or "UTC").upper()
        tzinfo = TZ_OFFSETS.get(tz_token, UTC)
        if ann.group(5) and tz_token not in TZ_OFFSETS:
            warnings.append(
                ImportWarningItem(
                    row=row_num,
                    column=col,
                    message=f"Unknown timezone '{ann.group(5)}' in '{text}', defaulted to UTC",
                )
            )
        return datetime(
            base_d.year, base_d.month, base_d.day, hour, minute, second, tzinfo=tzinfo
        ).astimezone(UTC)

    warnings.append(
        ImportWarningItem(
            row=row_num,
            column=col,
            message=f"Unparseable timestamp '{text}' preserved as null",
        )
    )
    return None


def _extract_top_level_collected_at(payload: Any) -> str | None:
    if not isinstance(payload, dict):
        return None
    for key in ("coletado_em", "collected_at", "data_coleta"):
        if not _is_empty(payload.get(key)):
            return str(payload[key])
    coleta = payload.get("coleta")
    if isinstance(coleta, dict):
        for key in ("referencia_idade", "coletado_em", "collected_at", "data"):
            if not _is_empty(coleta.get(key)):
                return str(coleta[key])
    return None


def _extract_json_rows(
    payload: Any,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str | None]:
    """Flatten flat or nested weekly platform JSON exports into raw video & page dicts."""
    video_rows: list[dict[str, Any]] = []
    page_rows: list[dict[str, Any]] = []
    top_collected = _extract_top_level_collected_at(payload)

    def _append_video(item: Any, plat: Platform | None, section_collected: str | None) -> None:
        if not isinstance(item, dict):
            return
        row = dict(item)
        if plat is not None and _is_empty(row.get("platform")) and _is_empty(row.get("plataforma")):
            row["platform"] = plat
        if (
            section_collected is not None
            and _is_empty(row.get("collected_at"))
            and _is_empty(row.get("coletado_em"))
        ):
            row["collected_at"] = section_collected
        video_rows.append(row)

    def _append_page(item: Any, plat: Platform | None, section_collected: str | None) -> None:
        if not isinstance(item, dict):
            return
        row = dict(item)
        if plat is not None and _is_empty(row.get("platform")) and _is_empty(row.get("plataforma")):
            row["platform"] = plat
        if (
            section_collected is not None
            and _is_empty(row.get("date"))
            and _is_empty(row.get("data"))
        ):
            row["date"] = str(section_collected)[:10]
        page_rows.append(row)

    def _process_platform_block(
        block: Any, plat: Platform, inherited_collected: str | None
    ) -> None:
        if isinstance(block, list):
            for entry in block:
                _append_video(entry, plat, inherited_collected)
            return
        if not isinstance(block, dict):
            return
        local_collected = _extract_top_level_collected_at(block) or inherited_collected
        for list_key in ("videos", "semana_atual", "semana_anterior", "posts", "items"):
            entries = block.get(list_key)
            if isinstance(entries, list):
                for entry in entries:
                    _append_video(entry, plat, local_collected)
            elif isinstance(entries, dict):
                sub_collected = _extract_top_level_collected_at(entries) or local_collected
                for sub_key in ("videos", "posts", "items"):
                    if isinstance(entries.get(sub_key), list):
                        for entry in entries[sub_key]:
                            _append_video(entry, plat, sub_collected)
        resumo = block.get("resumo_semanal")
        if isinstance(resumo, dict):
            _append_page(resumo, plat, local_collected)
        elif isinstance(resumo, list):
            for entry in resumo:
                _append_page(entry, plat, local_collected)

    if isinstance(payload, list):
        for entry in payload:
            _append_video(entry, None, top_collected)
        return video_rows, page_rows, top_collected

    if isinstance(payload, dict):
        videos_node = payload.get("videos")
        if isinstance(videos_node, list):
            for entry in videos_node:
                _append_video(entry, None, top_collected)
        elif isinstance(videos_node, dict):
            for key, block in videos_node.items():
                plat = normalize_platform(key)
                if plat is not None:
                    _process_platform_block(block, plat, top_collected)

        if isinstance(payload.get("pages"), list):
            for entry in payload["pages"]:
                _append_page(entry, None, top_collected)

        plataformas = payload.get("plataformas") or payload.get("platforms")
        if isinstance(plataformas, dict):
            for key, block in plataformas.items():
                plat = normalize_platform(key)
                if plat is not None:
                    _process_platform_block(block, plat, top_collected)

        for key, value in payload.items():
            if key in ("videos", "pages", "plataformas", "platforms", "resumo_semanal"):
                continue
            plat = normalize_platform(key)
            if plat is not None:
                _process_platform_block(value, plat, top_collected)

    return video_rows, page_rows, top_collected


def infer_column_mapping(
    source_columns: list[str],
    override: dict[str, str] | None = None,
) -> dict[str, str]:
    """Map source column names -> canonical video fields, applying optional overrides."""
    mapping: dict[str, str] = {}
    for col in source_columns:
        canonical = VIDEO_ALIAS_MAP.get(normalize_key(col))
        if canonical is not None:
            mapping[col] = canonical

    if override:
        for k, v in override.items():
            if not k or not v:
                continue
            if v in CANONICAL_VIDEO_FIELDS:
                mapping[k] = v
            elif k in CANONICAL_VIDEO_FIELDS:
                mapping[v] = k
    return mapping


def _parse_embedded_pages(
    raw_pages: list[dict[str, Any]], warnings: list[ImportWarningItem]
) -> list[PageRow]:
    pages: list[PageRow] = []
    for idx, raw in enumerate(raw_pages, start=1):
        plat = normalize_platform(raw.get("platform") or raw.get("plataforma"))
        dt_raw = raw.get("date") or raw.get("data")
        views = normalize_int(raw.get("views") or raw.get("visualizacoes"), "views", idx, warnings)
        followers = normalize_int(
            raw.get("followers_total") or raw.get("seguidores_total") or raw.get("seguidores"),
            "followers_total",
            idx,
            warnings,
        )
        period_days = (
            normalize_int(
                raw.get("period_days") or raw.get("periodo_dias"),
                "period_days",
                idx,
                warnings,
            )
            or 7
        )
        if plat is None or dt_raw is None or views is None or followers is None:
            continue
        try:
            parsed_date = date.fromisoformat(str(dt_raw)[:10])
            pages.append(
                PageRow(
                    date=parsed_date,
                    platform=plat,
                    period_days=period_days,
                    views=views,
                    followers_total=followers,
                    followers_net=normalize_int(
                        raw.get("followers_net") or raw.get("seguidores_liquidos"),
                        "followers_net",
                        idx,
                        warnings,
                    ),
                    likes=normalize_int(
                        raw.get("likes") or raw.get("curtidas"), "likes", idx, warnings
                    ),
                    comments=normalize_int(
                        raw.get("comments") or raw.get("comentarios"), "comments", idx, warnings
                    ),
                    shares=normalize_int(
                        raw.get("shares") or raw.get("compartilhamentos"), "shares", idx, warnings
                    ),
                    saves=normalize_int(
                        raw.get("saves") or raw.get("salvamentos"), "saves", idx, warnings
                    ),
                    profile_visits=normalize_int(
                        raw.get("profile_visits") or raw.get("visitas_perfil"),
                        "profile_visits",
                        idx,
                        warnings,
                    ),
                    unique_viewers=normalize_int(
                        raw.get("unique_viewers") or raw.get("espectadores_unicos"),
                        "unique_viewers",
                        idx,
                        warnings,
                    ),
                    watch_time_hours=normalize_duration(
                        raw.get("watch_time_hours"), "watch_time_hours", idx, warnings
                    ),
                    impressions=normalize_int(
                        raw.get("impressions") or raw.get("impressoes"),
                        "impressions",
                        idx,
                        warnings,
                    ),
                    ctr_pct=normalize_percentage(
                        raw.get("ctr_pct") or raw.get("ctr"), "ctr_pct", idx, warnings
                    ),
                )
            )
        except (ValueError, ValidationError):
            continue
    return pages


def ingest_content(
    content: str,
    filename: str = "upload.csv",
    column_mapping: dict[str, str] | None = None,
    default_collected_at: str | None = None,
    pages_content: str | None = None,
    pages_filename: str = "pages.csv",
) -> IngestResult:
    stripped = content.lstrip("\ufeff").strip()
    is_json = filename.lower().endswith(".json") or stripped.startswith(("{", "["))
    detected_format: Literal["csv", "json"] = "json" if is_json else "csv"

    warnings: list[ImportWarningItem] = []
    errors: list[ValidationErrorItem] = []
    raw_rows: list[dict[str, Any]] = []
    embedded_pages: list[dict[str, Any]] = []
    fallback_collected_str = default_collected_at

    if is_json:
        try:
            payload = json.loads(stripped)
        except json.JSONDecodeError as exc:
            errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=exc.lineno,
                    column=None,
                    message=f"Invalid JSON syntax: {exc.msg}",
                )
            )
            return IngestResult(
                detected_format="json",
                source_columns=[],
                inferred_mapping={},
                videos=[],
                pages=[],
                total_rows=0,
                pages_total_rows=0,
                null_counts={},
                warnings=warnings,
                errors=errors,
            )
        raw_rows, embedded_pages, json_collected = _extract_json_rows(payload)
        if json_collected:
            fallback_collected_str = json_collected
    else:
        reader = csv.DictReader(io.StringIO(content.lstrip("\ufeff")))
        if not reader.fieldnames:
            errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=1,
                    column=None,
                    message="CSV file is empty or missing header row",
                )
            )
            return IngestResult(
                detected_format="csv",
                source_columns=[],
                inferred_mapping={},
                videos=[],
                pages=[],
                total_rows=0,
                pages_total_rows=0,
                null_counts={},
                warnings=warnings,
                errors=errors,
            )
        for raw_row in reader:
            cleaned_row = {k.strip(): v for k, v in raw_row.items() if k is not None}
            if all(_is_empty(v) for v in cleaned_row.values()):
                continue
            raw_rows.append(cleaned_row)

    # Collect ordered source columns across all extracted rows
    source_columns: list[str] = []
    seen_cols: set[str] = set()
    for row in raw_rows:
        for col in row:
            if col not in seen_cols:
                seen_cols.add(col)
                source_columns.append(col)

    inferred = infer_column_mapping(source_columns, override=column_mapping)

    # Pre-parse fallback collected_at once if present
    fallback_collected_dt: datetime | None = None
    fallback_local_date: date | None = None
    if fallback_collected_str:
        fallback_local_date = _extract_leading_date(fallback_collected_str)
        fallback_collected_dt = normalize_timestamp(
            fallback_collected_str, "collected_at", 0, warnings
        )

    videos: list[VideoRow] = []
    row_offset = 1 if is_json else 2

    for idx, raw_row in enumerate(raw_rows):
        row_num = idx + row_offset
        mapped: dict[str, Any] = {}
        mapped_priority: dict[str, int] = {}
        for src_col, raw_val in raw_row.items():
            canonical = inferred.get(src_col)
            if canonical is None:
                continue
            prio = ALIAS_PRIORITY.get(normalize_key(src_col), 20)
            has_existing = canonical in mapped and not _is_empty(mapped[canonical])
            if not has_existing or (
                not _is_empty(raw_val) and prio > mapped_priority.get(canonical, -1)
            ):
                mapped[canonical] = raw_val
                mapped_priority[canonical] = prio

        row_errors: list[ValidationErrorItem] = []
        platform = normalize_platform(mapped.get("platform"))
        if platform is None:
            row_errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=row_num,
                    column="platform",
                    message=(
                        f"Invalid or missing platform '{mapped.get('platform')}' "
                        "(expected tiktok, youtube, or instagram)"
                    ),
                )
            )

        url_raw = mapped.get("url")
        url = None if _is_empty(url_raw) else str(url_raw).strip()

        video_id_raw = mapped.get("video_id")
        video_id = None if _is_empty(video_id_raw) else str(video_id_raw).strip()
        if platform == "instagram":
            ig_code = extract_instagram_shortcode(url)
            if ig_code:
                video_id = ig_code
        if video_id is None:
            row_errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=row_num,
                    column="video_id",
                    message="Required field 'video_id' is empty",
                )
            )

        title_raw = mapped.get("title")
        title = None if _is_empty(title_raw) else str(title_raw).strip()
        if title is None:
            row_errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=row_num,
                    column="title",
                    message="Required field 'title' is empty",
                )
            )

        pub_dt = normalize_timestamp(mapped.get("published_at"), "published_at", row_num, warnings)
        if pub_dt is None:
            row_errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=row_num,
                    column="published_at",
                    message="Required field 'published_at' is missing or invalid",
                )
            )

        raw_col_at = mapped.get("collected_at")
        date_only_col = _parse_date_only(raw_col_at)
        if (
            date_only_col is not None
            and fallback_collected_dt is not None
            and (
                date_only_col == fallback_local_date
                or date_only_col == fallback_collected_dt.date()
            )
        ):
            col_dt: datetime | None = fallback_collected_dt
        else:
            col_dt = normalize_timestamp(raw_col_at, "collected_at", row_num, warnings)

        if col_dt is None and fallback_collected_dt is not None:
            col_dt = fallback_collected_dt
            warnings.append(
                ImportWarningItem(
                    row=row_num,
                    column="collected_at",
                    message="Missing row collected_at; used top-level/default fallback timestamp",
                )
            )
        if col_dt is None:
            row_errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=row_num,
                    column="collected_at",
                    message=(
                        "Required field 'collected_at' is missing "
                        "(provide column or default_collected_at)"
                    ),
                )
            )

        if pub_dt is not None and col_dt is not None and col_dt < pub_dt:
            row_errors.append(
                ValidationErrorItem(
                    file=filename,
                    row=row_num,
                    column="collected_at",
                    message="collected_at cannot be earlier than published_at",
                )
            )

        content_id_raw = mapped.get("content_id")
        content_id = None if _is_empty(content_id_raw) else str(content_id_raw).strip()

        payload_dict: dict[str, Any] = {
            "content_id": content_id,
            "platform": platform,
            "video_id": video_id,
            "title": title,
            "published_at": pub_dt,
            "collected_at": col_dt,
            "url": url,
        }

        for col in INT_VIDEO_FIELDS:
            parsed_int = normalize_int(mapped.get(col), col, row_num, warnings)
            if col in VIDEOS_REQUIRED_COLUMNS and parsed_int is None:
                row_errors.append(
                    ValidationErrorItem(
                        file=filename,
                        row=row_num,
                        column=col,
                        message=f"Required integer field '{col}' is empty or invalid",
                    )
                )
            payload_dict[col] = parsed_int

        for col in DURATION_VIDEO_FIELDS:
            payload_dict[col] = normalize_duration(mapped.get(col), col, row_num, warnings)

        for col in HOURS_VIDEO_FIELDS:
            payload_dict[col] = normalize_hours(mapped.get(col), col, row_num, warnings)

        for col in PCT_VIDEO_FIELDS:
            payload_dict[col] = normalize_percentage(mapped.get(col), col, row_num, warnings)

        if row_errors:
            errors.extend(row_errors)
            continue

        assert pub_dt is not None and col_dt is not None
        derived = compute_video_derived_fields(
            views=payload_dict["views"],
            likes=payload_dict["likes"],
            comments=payload_dict["comments"],
            shares=payload_dict["shares"],
            followers_gained=payload_dict["followers_gained"],
            published_at=pub_dt,
            collected_at=col_dt,
        )
        payload_dict.update(derived)

        try:
            videos.append(VideoRow.model_validate(payload_dict))
        except ValidationError as exc:
            for issue in exc.errors():
                col_name = str(issue["loc"][0]) if issue.get("loc") else None
                errors.append(
                    ValidationErrorItem(
                        file=filename,
                        row=row_num,
                        column=col_name,
                        message=issue["msg"],
                    )
                )

    pages: list[PageRow] = []
    pages_total = len(embedded_pages)
    if embedded_pages:
        pages.extend(_parse_embedded_pages(embedded_pages, warnings))

    if pages_content is not None:
        parsed_pages = parse_pages_csv(pages_content, file_label=pages_filename)
        pages.extend(parsed_pages.rows)
        pages_total += len(parsed_pages.rows) + len(parsed_pages.errors)
        errors.extend(parsed_pages.errors)

    if len(videos) == 0 and len(pages) == 0:
        warnings.append(
            ImportWarningItem(
                row=None,
                column=None,
                message=(
                    "No valid rows recognized in file — check the file structure or column mapping."
                ),
            )
        )

    null_counts = {
        col: sum(1 for v in videos if getattr(v, col) is None) for col in VIDEOS_ALL_COLUMNS
    }

    return IngestResult(
        detected_format=detected_format,
        source_columns=source_columns,
        inferred_mapping=inferred,
        videos=videos,
        pages=pages,
        total_rows=len(raw_rows),
        pages_total_rows=pages_total,
        null_counts=null_counts,
        warnings=warnings,
        errors=errors,
    )
