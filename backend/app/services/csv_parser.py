"""Strict CSV parsing and schema validation preserving explicit null semantics."""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

from pydantic import ValidationError

from app.models.schemas import PageRow, ValidationErrorItem, VideoRow

ALLOWED_PLATFORMS = {"tiktok", "youtube", "instagram"}

PAGES_REQUIRED_COLUMNS = [
    "date",
    "platform",
    "period_days",
    "views",
    "followers_total",
]
PAGES_OPTIONAL_COLUMNS = [
    "followers_net",
    "likes",
    "comments",
    "shares",
    "saves",
    "profile_visits",
    "unique_viewers",
    "watch_time_hours",
    "impressions",
    "ctr_pct",
]
PAGES_ALL_COLUMNS = PAGES_REQUIRED_COLUMNS + PAGES_OPTIONAL_COLUMNS

VIDEOS_REQUIRED_COLUMNS = [
    "content_id",
    "platform",
    "video_id",
    "title",
    "published_at",
    "collected_at",
    "views",
    "likes",
    "comments",
    "shares",
]
VIDEOS_OPTIONAL_COLUMNS = [
    "duration_sec",
    "saves",
    "reposts",
    "followers_gained",
    "unique_viewers",
    "avg_watch_time_sec",
    "completion_rate_pct",
    "retention_3s_pct",
    "retention_5s_pct",
    "retention_30s_pct",
    "stayed_to_watch_pct",
    "watch_time_hours",
    "audience_viewers",
    "engaged_accounts",
    "url",
]
VIDEOS_ALL_COLUMNS = VIDEOS_REQUIRED_COLUMNS + VIDEOS_OPTIONAL_COLUMNS

PAGES_INT_FIELDS = {
    "period_days",
    "views",
    "followers_total",
    "followers_net",
    "likes",
    "comments",
    "shares",
    "saves",
    "profile_visits",
    "unique_viewers",
    "impressions",
}
PAGES_FLOAT_FIELDS = {"watch_time_hours", "ctr_pct"}

VIDEOS_INT_FIELDS = {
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
VIDEOS_FLOAT_FIELDS = {
    "duration_sec",
    "avg_watch_time_sec",
    "completion_rate_pct",
    "retention_3s_pct",
    "retention_5s_pct",
    "retention_30s_pct",
    "stayed_to_watch_pct",
    "watch_time_hours",
}


@dataclass
class ParseResult[T]:
    rows: list[T]
    errors: list[ValidationErrorItem]
    null_rates: dict[str, float]


def _clean_cell(raw: str | None) -> str | None:
    """Return None for empty/whitespace-only cells; never coerce empty to 0."""
    if raw is None:
        return None
    stripped = raw.strip()
    return stripped if stripped != "" else None


def _parse_int(
    value: str | None, col: str, row_num: int, file_label: str
) -> tuple[int | None, ValidationErrorItem | None]:
    if value is None:
        return None, None
    try:
        parsed = int(value)
        return parsed, None
    except ValueError:
        return None, ValidationErrorItem(
            file=file_label,
            row=row_num,
            column=col,
            message=f"Expected integer, got '{value}'",
        )


def _parse_float(
    value: str | None, col: str, row_num: int, file_label: str
) -> tuple[float | None, ValidationErrorItem | None]:
    if value is None:
        return None, None
    try:
        parsed = float(value)
        if parsed != parsed or parsed in (float("inf"), float("-inf")):
            raise ValueError("non-finite")
        return parsed, None
    except ValueError:
        return None, ValidationErrorItem(
            file=file_label,
            row=row_num,
            column=col,
            message=f"Expected finite float, got '{value}'",
        )


def _parse_iso_date(
    value: str | None, col: str, row_num: int, file_label: str
) -> tuple[date | None, ValidationErrorItem | None]:
    if value is None:
        return None, ValidationErrorItem(
            file=file_label,
            row=row_num,
            column=col,
            message="Required ISO date (YYYY-MM-DD) is missing",
        )
    try:
        return date.fromisoformat(value), None
    except ValueError:
        return None, ValidationErrorItem(
            file=file_label,
            row=row_num,
            column=col,
            message=f"Invalid ISO date '{value}' (expected YYYY-MM-DD)",
        )


def _parse_iso_datetime(
    value: str | None, col: str, row_num: int, file_label: str
) -> tuple[datetime | None, ValidationErrorItem | None]:
    if value is None:
        return None, ValidationErrorItem(
            file=file_label,
            row=row_num,
            column=col,
            message="Required ISO date or datetime is missing",
        )
    normalized = value.replace("Z", "+00:00")
    try:
        if len(normalized) == 10:
            parsed_date = date.fromisoformat(normalized)
            return (
                datetime(parsed_date.year, parsed_date.month, parsed_date.day, tzinfo=UTC),
                None,
            )
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return dt.astimezone(UTC), None
    except ValueError:
        return None, ValidationErrorItem(
            file=file_label,
            row=row_num,
            column=col,
            message=f"Invalid ISO date/datetime '{value}'",
        )


def compute_video_derived_fields(
    views: int,
    likes: int,
    comments: int,
    shares: int,
    followers_gained: int | None,
    published_at: datetime,
    collected_at: datetime,
    reference_at: datetime | None = None,
) -> dict[str, Any]:
    ref_dt = reference_at if reference_at is not None else collected_at
    age_days = round((ref_dt - published_at).total_seconds() / 86400.0, 4)
    maturing = age_days < 2.0
    core_engagement_rate = (
        round(((likes + comments + shares) / views) * 100.0, 4) if views > 0 else None
    )
    shares_per_1k = round((shares / views) * 1000.0, 4) if views >= 100 else None
    followers_per_1k = (
        round((followers_gained / views) * 1000.0, 4)
        if views >= 100 and followers_gained is not None
        else None
    )
    return {
        "age_days": age_days,
        "maturing": maturing,
        "core_engagement_rate": core_engagement_rate,
        "shares_per_1k": shares_per_1k,
        "followers_per_1k": followers_per_1k,
    }


def compute_null_rates(rows: list[Any], columns: list[str]) -> dict[str, float]:
    if not rows:
        return {col: 0.0 for col in columns}
    total = len(rows)
    rates: dict[str, float] = {}
    for col in columns:
        nulls = sum(1 for row in rows if getattr(row, col) is None)
        rates[col] = round(nulls / total, 4)
    return rates


def parse_pages_csv(content: str, file_label: str = "pages.csv") -> ParseResult[PageRow]:
    reader = csv.DictReader(io.StringIO(content.lstrip("\ufeff")))
    if not reader.fieldnames:
        return ParseResult(
            rows=[],
            errors=[
                ValidationErrorItem(
                    file=file_label,
                    row=1,
                    column=None,
                    message="CSV file is empty or missing header row",
                )
            ],
            null_rates={col: 0.0 for col in PAGES_ALL_COLUMNS},
        )

    headers = [h.strip() for h in reader.fieldnames if h is not None]
    errors: list[ValidationErrorItem] = []
    missing_cols = [col for col in PAGES_REQUIRED_COLUMNS if col not in headers]
    if missing_cols:
        for col in missing_cols:
            errors.append(
                ValidationErrorItem(
                    file=file_label,
                    row=1,
                    column=col,
                    message=f"Missing required column '{col}'",
                )
            )
        return ParseResult(
            rows=[],
            errors=errors,
            null_rates={col: 0.0 for col in PAGES_ALL_COLUMNS},
        )

    rows: list[PageRow] = []
    for row_num, raw_row in enumerate(reader, start=2):
        # Skip completely empty lines
        if all(_clean_cell(v) is None for v in raw_row.values()):
            continue

        row_errors: list[ValidationErrorItem] = []
        cleaned = {k.strip(): _clean_cell(v) for k, v in raw_row.items() if k is not None}

        parsed_date, err = _parse_iso_date(cleaned.get("date"), "date", row_num, file_label)
        if err:
            row_errors.append(err)

        platform_raw = cleaned.get("platform")
        platform = platform_raw.lower() if platform_raw else None
        if platform not in ALLOWED_PLATFORMS:
            row_errors.append(
                ValidationErrorItem(
                    file=file_label,
                    row=row_num,
                    column="platform",
                    message=(
                        f"Invalid platform '{platform_raw}' "
                        "(expected tiktok, youtube, or instagram)"
                    ),
                )
            )

        payload: dict[str, Any] = {"date": parsed_date, "platform": platform}
        for col in PAGES_INT_FIELDS:
            val, err = _parse_int(cleaned.get(col), col, row_num, file_label)
            if err:
                row_errors.append(err)
            if col in PAGES_REQUIRED_COLUMNS and val is None and err is None:
                row_errors.append(
                    ValidationErrorItem(
                        file=file_label,
                        row=row_num,
                        column=col,
                        message=f"Required field '{col}' is empty",
                    )
                )
            payload[col] = val

        for col in PAGES_FLOAT_FIELDS:
            val, err = _parse_float(cleaned.get(col), col, row_num, file_label)
            if err:
                row_errors.append(err)
            payload[col] = val

        if row_errors:
            errors.extend(row_errors)
            continue

        try:
            rows.append(PageRow.model_validate(payload))
        except ValidationError as exc:
            for issue in exc.errors():
                col_name = str(issue["loc"][0]) if issue.get("loc") else None
                errors.append(
                    ValidationErrorItem(
                        file=file_label,
                        row=row_num,
                        column=col_name,
                        message=issue["msg"],
                    )
                )

    return ParseResult(
        rows=rows,
        errors=errors,
        null_rates=compute_null_rates(rows, PAGES_ALL_COLUMNS),
    )


def parse_videos_csv(content: str, file_label: str = "videos.csv") -> ParseResult[VideoRow]:
    reader = csv.DictReader(io.StringIO(content.lstrip("\ufeff")))
    if not reader.fieldnames:
        return ParseResult(
            rows=[],
            errors=[
                ValidationErrorItem(
                    file=file_label,
                    row=1,
                    column=None,
                    message="CSV file is empty or missing header row",
                )
            ],
            null_rates={col: 0.0 for col in VIDEOS_ALL_COLUMNS},
        )

    headers = [h.strip() for h in reader.fieldnames if h is not None]
    errors: list[ValidationErrorItem] = []
    missing_cols = [col for col in VIDEOS_REQUIRED_COLUMNS if col not in headers]
    if missing_cols:
        for col in missing_cols:
            errors.append(
                ValidationErrorItem(
                    file=file_label,
                    row=1,
                    column=col,
                    message=f"Missing required column '{col}'",
                )
            )
        return ParseResult(
            rows=[],
            errors=errors,
            null_rates={col: 0.0 for col in VIDEOS_ALL_COLUMNS},
        )

    rows: list[VideoRow] = []
    for row_num, raw_row in enumerate(reader, start=2):
        if all(_clean_cell(v) is None for v in raw_row.values()):
            continue

        row_errors: list[ValidationErrorItem] = []
        cleaned = {k.strip(): _clean_cell(v) for k, v in raw_row.items() if k is not None}

        platform_raw = cleaned.get("platform")
        platform = platform_raw.lower() if platform_raw else None
        if platform not in ALLOWED_PLATFORMS:
            row_errors.append(
                ValidationErrorItem(
                    file=file_label,
                    row=row_num,
                    column="platform",
                    message=(
                        f"Invalid platform '{platform_raw}' "
                        "(expected tiktok, youtube, or instagram)"
                    ),
                )
            )

        for req_str in ("video_id", "title"):
            if cleaned.get(req_str) is None:
                row_errors.append(
                    ValidationErrorItem(
                        file=file_label,
                        row=row_num,
                        column=req_str,
                        message=f"Required field '{req_str}' is empty",
                    )
                )

        pub_dt, err = _parse_iso_datetime(
            cleaned.get("published_at"), "published_at", row_num, file_label
        )
        if err:
            row_errors.append(err)

        col_dt, err = _parse_iso_datetime(
            cleaned.get("collected_at"), "collected_at", row_num, file_label
        )
        if err:
            row_errors.append(err)

        if pub_dt is not None and col_dt is not None and col_dt < pub_dt:
            row_errors.append(
                ValidationErrorItem(
                    file=file_label,
                    row=row_num,
                    column="collected_at",
                    message="collected_at cannot be earlier than published_at",
                )
            )

        payload: dict[str, Any] = {
            "content_id": cleaned.get("content_id"),  # nullable for assisted matcher
            "platform": platform,
            "video_id": cleaned.get("video_id"),
            "title": cleaned.get("title"),
            "published_at": pub_dt,
            "collected_at": col_dt,
            "url": cleaned.get("url"),
        }

        for col in VIDEOS_INT_FIELDS:
            val, err = _parse_int(cleaned.get(col), col, row_num, file_label)
            if err:
                row_errors.append(err)
            if col in VIDEOS_REQUIRED_COLUMNS and val is None and err is None:
                row_errors.append(
                    ValidationErrorItem(
                        file=file_label,
                        row=row_num,
                        column=col,
                        message=f"Required field '{col}' is empty",
                    )
                )
            payload[col] = val

        for col in VIDEOS_FLOAT_FIELDS:
            val, err = _parse_float(cleaned.get(col), col, row_num, file_label)
            if err:
                row_errors.append(err)
            payload[col] = val

        if row_errors:
            errors.extend(row_errors)
            continue

        assert pub_dt is not None and col_dt is not None
        derived = compute_video_derived_fields(
            views=payload["views"],
            likes=payload["likes"],
            comments=payload["comments"],
            shares=payload["shares"],
            followers_gained=payload["followers_gained"],
            published_at=pub_dt,
            collected_at=col_dt,
        )
        payload.update(derived)

        try:
            rows.append(VideoRow.model_validate(payload))
        except ValidationError as exc:
            for issue in exc.errors():
                col_name = str(issue["loc"][0]) if issue.get("loc") else None
                errors.append(
                    ValidationErrorItem(
                        file=file_label,
                        row=row_num,
                        column=col_name,
                        message=issue["msg"],
                    )
                )

    return ParseResult(
        rows=rows,
        errors=errors,
        null_rates=compute_null_rates(rows, VIDEOS_ALL_COLUMNS),
    )
