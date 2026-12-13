"""API v1 routes for templates, dataset persistence, import, analytics, and matching."""

from __future__ import annotations

import json
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Body, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import PlainTextResponse

from app.config import settings
from app.models.schemas import (
    CrossPlatformResponse,
    DatasetListResponse,
    DeleteDatasetResponse,
    Granularity,
    ImportCommitResponse,
    ImportPreviewResponse,
    InsightsResponse,
    MatchConfirmationRequest,
    MatchConfirmationResponse,
    MatchesResponse,
    MatchSuggestionsRequest,
    MatchSuggestionsResponse,
    OutliersResponse,
    OverviewResponse,
    Platform,
    SnapshotEvolutionResponse,
    TrendsResponse,
    UploadResponse,
    ValidationErrorItem,
)
from app.services.analytics import (
    compute_cross_platform,
    compute_insights,
    compute_match_suggestions,
    compute_outliers,
    compute_overview,
    compute_trends,
)
from app.services.csv_parser import (
    ALLOWED_PLATFORMS,
    PAGES_ALL_COLUMNS,
    VIDEOS_ALL_COLUMNS,
    parse_pages_csv,
    parse_videos_csv,
)
from app.services.ingestor import ingest_content
from app.services.store import DatasetRecord, DatasetStore, MissingVideosError

router = APIRouter(prefix="/api/v1", tags=["analytics"])

VIDEO_TREND_METRICS = {
    "views",
    "likes",
    "comments",
    "shares",
    "saves",
    "followers_gained",
    "core_engagement_rate",
    "shares_per_1k",
    "followers_per_1k",
    "retention_3s_pct",
    "completion_rate_pct",
    "avg_watch_time_sec",
}
PAGE_TREND_METRICS = {
    "views",
    "followers_total",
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
    "core_engagement_rate",
}


def _get_store(request: Request) -> DatasetStore:
    return request.app.state.store


def _get_dataset_or_404(request: Request, dataset_id: str) -> DatasetRecord:
    record = _get_store(request).get(dataset_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
    return record


def _parse_platforms(raw: list[str] | None) -> list[Platform] | None:
    if not raw:
        return None
    parsed: list[Platform] = []
    for item in raw:
        for token in item.split(","):
            cleaned = token.strip().lower()
            if not cleaned:
                continue
            if cleaned not in ALLOWED_PLATFORMS:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Invalid platform '{cleaned}'. Allowed values: {sorted(ALLOWED_PLATFORMS)}"
                    ),
                )
            if cleaned not in parsed:
                parsed.append(cleaned)  # type: ignore[arg-type]
    return parsed or None


def _parse_column_mapping_json(raw: str | None) -> dict[str, str] | None:
    if not raw or not raw.strip():
        return None
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=400, detail=f"Invalid column_mapping JSON: {exc.msg}"
        ) from exc
    if not isinstance(parsed, dict) or not all(
        isinstance(k, str) and isinstance(v, str) for k, v in parsed.items()
    ):
        raise HTTPException(
            status_code=400,
            detail="column_mapping must be a JSON object mapping strings to strings",
        )
    return parsed


@router.get("/templates/{kind}", response_class=PlainTextResponse)
def download_template(kind: Literal["pages", "videos"]) -> PlainTextResponse:
    filename = f"{kind}_template.csv"
    template_path = settings.templates_dir / filename
    if template_path.is_file():
        csv_text = template_path.read_text(encoding="utf-8")
    else:
        cols = PAGES_ALL_COLUMNS if kind == "pages" else VIDEOS_ALL_COLUMNS
        csv_text = ",".join(cols) + "\n"
    return PlainTextResponse(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/datasets", response_model=DatasetListResponse)
def list_datasets(request: Request) -> DatasetListResponse:
    return DatasetListResponse(datasets=_get_store(request).list_summaries())


@router.delete("/datasets/{dataset_id}", response_model=DeleteDatasetResponse)
def delete_dataset(request: Request, dataset_id: str) -> DeleteDatasetResponse:
    outcome = _get_store(request).delete(dataset_id)
    if outcome == "demo_protected":
        raise HTTPException(status_code=400, detail="The built-in 'demo' dataset cannot be deleted")
    if outcome == "not_found":
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
    return DeleteDatasetResponse(dataset_id=dataset_id)


@router.post("/datasets/upload", response_model=UploadResponse)
async def upload_dataset(
    request: Request,
    pages_csv: Annotated[UploadFile | None, File()] = None,
    videos_csv: Annotated[UploadFile | None, File()] = None,
    name: Annotated[str | None, Form()] = None,
) -> UploadResponse:
    if pages_csv is None and videos_csv is None:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one CSV file: 'pages_csv' and/or 'videos_csv'.",
        )

    errors: list[ValidationErrorItem] = []
    null_rates: dict[str, dict[str, float]] = {}
    pages_rows = []
    videos_rows = []

    if pages_csv is not None:
        raw_bytes = await pages_csv.read()
        try:
            text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=400, detail="pages_csv must be valid UTF-8") from exc
        parsed_pages = parse_pages_csv(text, file_label=pages_csv.filename or "pages.csv")
        pages_rows = parsed_pages.rows
        errors.extend(parsed_pages.errors)
        null_rates["pages"] = parsed_pages.null_rates

    if videos_csv is not None:
        raw_bytes = await videos_csv.read()
        try:
            text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=400, detail="videos_csv must be valid UTF-8") from exc
        parsed_videos = parse_videos_csv(text, file_label=videos_csv.filename or "videos.csv")
        videos_rows = parsed_videos.rows
        errors.extend(parsed_videos.errors)
        null_rates["videos"] = parsed_videos.null_rates

    record = _get_store(request).create(pages=pages_rows, videos=videos_rows, name=name)
    return UploadResponse(
        dataset_id=record.dataset_id,
        name=record.name,
        pages_row_count=len(pages_rows),
        videos_row_count=len(videos_rows),
        validation_errors=errors,
        null_rates=null_rates,
    )


@router.post("/datasets/import/preview", response_model=ImportPreviewResponse)
async def preview_import(
    request: Request,
    file: Annotated[UploadFile, File()],
    pages_file: Annotated[UploadFile | None, File()] = None,
    column_mapping: Annotated[str | None, Form()] = None,
    default_collected_at: Annotated[str | None, Form()] = None,
    dataset_id: Annotated[str | None, Form()] = None,
) -> ImportPreviewResponse:
    if dataset_id:
        _get_dataset_or_404(request, dataset_id)

    mapping_override = _parse_column_mapping_json(column_mapping)
    raw_bytes = await file.read()
    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="file must be valid UTF-8") from exc

    pages_text: str | None = None
    pages_name = "pages.csv"
    if pages_file is not None:
        pages_bytes = await pages_file.read()
        try:
            pages_text = pages_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=400, detail="pages_file must be valid UTF-8") from exc
        pages_name = pages_file.filename or "pages.csv"

    result = ingest_content(
        content=text,
        filename=file.filename or "upload.csv",
        column_mapping=mapping_override,
        default_collected_at=default_collected_at,
        pages_content=pages_text,
        pages_filename=pages_name,
    )

    sample_rows = [v.model_dump(mode="json") for v in result.videos[:10]]
    return ImportPreviewResponse(
        detected_format=result.detected_format,
        source_columns=result.source_columns,
        inferred_mapping=result.inferred_mapping,
        sample_rows=sample_rows,
        total_rows=result.total_rows,
        valid_rows=len(result.videos),
        pages_total_rows=result.pages_total_rows,
        pages_valid_rows=len(result.pages),
        null_counts=result.null_counts,
        warnings=result.warnings,
        errors=result.errors,
    )


@router.post("/datasets/import/commit", response_model=ImportCommitResponse)
async def commit_import(
    request: Request,
    file: Annotated[UploadFile, File()],
    pages_file: Annotated[UploadFile | None, File()] = None,
    column_mapping: Annotated[str | None, Form()] = None,
    default_collected_at: Annotated[str | None, Form()] = None,
    dataset_id: Annotated[str | None, Form()] = None,
    name: Annotated[str | None, Form()] = None,
) -> ImportCommitResponse:
    store = _get_store(request)
    if dataset_id and store.get(dataset_id) is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")

    mapping_override = _parse_column_mapping_json(column_mapping)
    raw_bytes = await file.read()
    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="file must be valid UTF-8") from exc

    pages_text: str | None = None
    pages_name = "pages.csv"
    if pages_file is not None:
        pages_bytes = await pages_file.read()
        try:
            pages_text = pages_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=400, detail="pages_file must be valid UTF-8") from exc
        pages_name = pages_file.filename or "pages.csv"

    result = ingest_content(
        content=text,
        filename=file.filename or "upload.csv",
        column_mapping=mapping_override,
        default_collected_at=default_collected_at,
        pages_content=pages_text,
        pages_filename=pages_name,
    )

    if len(result.videos) == 0 and len(result.pages) == 0:
        raise HTTPException(
            status_code=422,
            detail=("No valid rows recognized in file — check the file format or column mapping."),
        )

    if dataset_id:
        record, stats = store.upsert_into_dataset(
            dataset_id=dataset_id,
            pages=result.pages,
            videos=result.videos,
        )
        if record is None or stats is None:
            raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
        return ImportCommitResponse(
            dataset_id=record.dataset_id,
            name=record.name,
            raw_rows_processed=result.total_rows,
            snapshots_upserted=stats.snapshots_upserted,
            unique_videos=stats.unique_videos,
            overlap_videos_updated=stats.overlap_videos_updated,
            pages_upserted=stats.pages_upserted,
            warnings=result.warnings,
            errors=result.errors,
        )

    record = store.create(pages=result.pages, videos=result.videos, name=name)
    return ImportCommitResponse(
        dataset_id=record.dataset_id,
        name=record.name,
        raw_rows_processed=result.total_rows,
        snapshots_upserted=len(result.videos),
        unique_videos=len(record.videos),
        overlap_videos_updated=0,
        pages_upserted=len(result.pages),
        warnings=result.warnings,
        errors=result.errors,
    )


@router.get("/datasets/{dataset_id}/snapshots/evolution", response_model=SnapshotEvolutionResponse)
def get_snapshot_evolution(
    request: Request,
    dataset_id: str,
) -> SnapshotEvolutionResponse:
    evolution = _get_store(request).get_snapshot_evolution(dataset_id)
    if evolution is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
    return evolution


@router.get("/datasets/{dataset_id}/overview", response_model=OverviewResponse)
def get_overview(
    request: Request,
    dataset_id: str,
    platforms: Annotated[list[str] | None, Query()] = None,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
) -> OverviewResponse:
    record = _get_dataset_or_404(request, dataset_id)
    parsed_platforms = _parse_platforms(platforms)
    return compute_overview(
        dataset_id=record.dataset_id,
        pages=record.pages,
        videos=record.videos,
        platforms=parsed_platforms,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/datasets/{dataset_id}/cross-platform", response_model=CrossPlatformResponse)
def get_cross_platform(
    request: Request,
    dataset_id: str,
    platforms: Annotated[list[str] | None, Query()] = None,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    min_platforms: Annotated[int, Query(ge=1, le=3)] = 2,
) -> CrossPlatformResponse:
    record = _get_dataset_or_404(request, dataset_id)
    parsed_platforms = _parse_platforms(platforms)
    return compute_cross_platform(
        dataset_id=record.dataset_id,
        videos=record.videos,
        platforms=parsed_platforms,
        date_from=date_from,
        date_to=date_to,
        min_platforms=min_platforms,
    )


@router.get("/datasets/{dataset_id}/trends", response_model=TrendsResponse)
def get_trends(
    request: Request,
    dataset_id: str,
    platforms: Annotated[list[str] | None, Query()] = None,
    metric: Annotated[str, Query()] = "views",
    granularity: Annotated[Granularity, Query()] = "video",
) -> TrendsResponse:
    record = _get_dataset_or_404(request, dataset_id)
    parsed_platforms = _parse_platforms(platforms)
    allowed_metrics = (
        PAGE_TREND_METRICS if granularity in ("page", "weekly", "daily") else VIDEO_TREND_METRICS
    )
    if metric not in allowed_metrics:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Metric '{metric}' is not supported for granularity '{granularity}'. "
                f"Allowed metrics: {sorted(allowed_metrics)}"
            ),
        )
    return compute_trends(
        dataset_id=record.dataset_id,
        pages=record.pages,
        videos=record.videos,
        platforms=parsed_platforms,
        metric=metric,
        granularity=granularity,
    )


@router.get("/datasets/{dataset_id}/outliers", response_model=OutliersResponse)
def get_outliers(
    request: Request,
    dataset_id: str,
    platforms: Annotated[list[str] | None, Query()] = None,
) -> OutliersResponse:
    record = _get_dataset_or_404(request, dataset_id)
    parsed_platforms = _parse_platforms(platforms)
    return compute_outliers(
        dataset_id=record.dataset_id,
        videos=record.videos,
        platforms=parsed_platforms,
    )


@router.get("/datasets/{dataset_id}/insights", response_model=InsightsResponse)
def get_insights(
    request: Request,
    dataset_id: str,
    platforms: Annotated[list[str] | None, Query()] = None,
) -> InsightsResponse:
    record = _get_dataset_or_404(request, dataset_id)
    parsed_platforms = _parse_platforms(platforms)
    return compute_insights(
        dataset_id=record.dataset_id,
        videos=record.videos,
        platforms=parsed_platforms,
    )


@router.post("/datasets/{dataset_id}/match-suggestions", response_model=MatchSuggestionsResponse)
def post_match_suggestions(
    request: Request,
    dataset_id: str,
    payload: Annotated[MatchSuggestionsRequest | None, Body()] = None,
) -> MatchSuggestionsResponse:
    store = _get_store(request)
    record = _get_dataset_or_404(request, dataset_id)
    params = payload or MatchSuggestionsRequest()
    rejected_pairs = store.get_rejected_pair_keys(record.dataset_id)
    return compute_match_suggestions(
        dataset_id=record.dataset_id,
        videos=record.videos,
        request=params,
        rejected_pairs=rejected_pairs,
    )


@router.get("/datasets/{dataset_id}/matches", response_model=MatchesResponse)
def get_matches(request: Request, dataset_id: str) -> MatchesResponse:
    res = _get_store(request).get_matches(dataset_id)
    if res is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
    confirmed, rejected = res
    return MatchesResponse(
        dataset_id=dataset_id,
        confirmed_links=confirmed,
        rejected_pairs=rejected,
    )


@router.post("/datasets/{dataset_id}/match-confirmations", response_model=MatchConfirmationResponse)
def post_match_confirmation(
    request: Request,
    dataset_id: str,
    payload: MatchConfirmationRequest,
) -> MatchConfirmationResponse:
    store = _get_store(request)
    if payload.confirm is not None:
        try:
            confirmed = store.confirm_match(
                dataset_id=dataset_id,
                videos=payload.confirm.videos,
                content_id=payload.confirm.content_id,
            )
        except MissingVideosError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if confirmed is None:
            raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
        resolved_cid, links = confirmed
        return MatchConfirmationResponse(
            dataset_id=dataset_id,
            action="confirm",
            content_id=resolved_cid,
            confirmed_links=links,
        )

    assert payload.reject is not None
    rejected = store.reject_match(
        dataset_id=dataset_id,
        source=payload.reject.source,
        target=payload.reject.target,
    )
    if rejected is None:
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found")
    return MatchConfirmationResponse(
        dataset_id=dataset_id,
        action="reject",
        rejected_pair=rejected,
    )
