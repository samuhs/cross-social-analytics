"""Exact CSV/JSON row models and FastAPI v1/v0.2 response contracts."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

Platform = Literal["tiktok", "youtube", "instagram"]
TrendDirection = Literal["up", "flat", "down", "insufficient_data"]
OutlierDirection = Literal["high", "low"]
Granularity = Literal["video", "page", "weekly", "daily"]


class PageRow(BaseModel):
    date: date
    platform: Platform
    period_days: int = Field(gt=0)
    views: int = Field(ge=0)
    followers_total: int = Field(ge=0)
    followers_net: int | None = None
    likes: int | None = Field(default=None, ge=0)
    comments: int | None = Field(default=None, ge=0)
    shares: int | None = Field(default=None, ge=0)
    saves: int | None = Field(default=None, ge=0)
    profile_visits: int | None = Field(default=None, ge=0)
    unique_viewers: int | None = Field(default=None, ge=0)
    watch_time_hours: float | None = Field(default=None, ge=0.0)
    impressions: int | None = Field(default=None, ge=0)
    ctr_pct: float | None = Field(default=None, ge=0.0, le=100.0)


class VideoRow(BaseModel):
    content_id: str | None = None
    platform: Platform
    video_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    published_at: datetime
    collected_at: datetime
    views: int = Field(ge=0)
    likes: int = Field(ge=0)
    comments: int = Field(ge=0)
    shares: int = Field(ge=0)
    duration_sec: float | None = Field(default=None, gt=0.0)
    saves: int | None = Field(default=None, ge=0)
    reposts: int | None = Field(default=None, ge=0)
    followers_gained: int | None = Field(default=None, ge=0)
    unique_viewers: int | None = Field(default=None, ge=0)
    avg_watch_time_sec: float | None = Field(default=None, ge=0.0)
    completion_rate_pct: float | None = Field(default=None, ge=0.0)
    # Retention at 3s/5s/30s MUST allow values > 100% due to replays (e.g., YouTube Shorts 135%)
    retention_3s_pct: float | None = Field(default=None, ge=0.0)
    retention_5s_pct: float | None = Field(default=None, ge=0.0)
    retention_30s_pct: float | None = Field(default=None, ge=0.0)
    stayed_to_watch_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    watch_time_hours: float | None = Field(default=None, ge=0.0)
    audience_viewers: int | None = Field(default=None, ge=0)
    engaged_accounts: int | None = Field(default=None, ge=0)
    url: str | None = None

    # Derived analytics fields
    age_days: float
    maturing: bool
    core_engagement_rate: float | None = None
    shares_per_1k: float | None = None
    followers_per_1k: float | None = None


class ValidationErrorItem(BaseModel):
    file: str
    row: int | None = None
    column: str | None = None
    message: str


class ImportWarningItem(BaseModel):
    row: int | None = None
    column: str | None = None
    message: str


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "cross-social-analytics-backend"
    version: str = "0.2.0"
    datasets_loaded: int


class DatasetSummary(BaseModel):
    dataset_id: str
    name: str
    created_at: datetime
    updated_at: datetime
    pages_row_count: int
    videos_row_count: int
    unique_videos: int
    raw_observations: int
    snapshot_dates: list[str]
    platforms: list[Platform]
    is_demo: bool = False


class DatasetListResponse(BaseModel):
    datasets: list[DatasetSummary]


class DeleteDatasetResponse(BaseModel):
    deleted: bool = True
    dataset_id: str


class UploadResponse(BaseModel):
    dataset_id: str
    name: str
    pages_row_count: int
    videos_row_count: int
    validation_errors: list[ValidationErrorItem]
    null_rates: dict[str, dict[str, float]]


class ImportPreviewResponse(BaseModel):
    detected_format: Literal["csv", "json"]
    source_columns: list[str]
    inferred_mapping: dict[str, str]
    sample_rows: list[dict[str, Any]]
    total_rows: int
    valid_rows: int
    pages_total_rows: int = 0
    pages_valid_rows: int = 0
    null_counts: dict[str, int]
    warnings: list[ImportWarningItem]
    errors: list[ValidationErrorItem]


class ImportCommitResponse(BaseModel):
    dataset_id: str
    name: str
    raw_rows_processed: int
    snapshots_upserted: int
    unique_videos: int
    overlap_videos_updated: int
    pages_upserted: int = 0
    warnings: list[ImportWarningItem]
    errors: list[ValidationErrorItem]


class SnapshotHistoryPoint(BaseModel):
    collected_at: datetime
    views: int
    likes: int
    comments: int
    shares: int
    age_days: float
    maturing: bool


class SnapshotEvolutionItem(BaseModel):
    platform: Platform
    video_id: str
    title: str
    content_id: str | None
    snapshot_count: int
    prev_collected_at: datetime
    latest_collected_at: datetime
    prev_views: int
    latest_views: int
    delta_views: int
    delta_days: float
    history: list[SnapshotHistoryPoint]


class SnapshotEvolutionResponse(BaseModel):
    dataset_id: str
    total_tracked_videos: int
    items: list[SnapshotEvolutionItem]


class PlatformOverview(BaseModel):
    platform: Platform
    videos_count: int
    mature_videos_count: int
    maturing_videos_count: int
    total_video_views: int
    median_video_views: float | None
    median_core_engagement_rate: float | None
    median_shares_per_1k: float | None
    median_followers_per_1k: float | None
    pages_snapshots_count: int
    latest_followers_total: int | None
    total_page_views: int | None


class OverviewResponse(BaseModel):
    dataset_id: str
    filters: dict[str, Any]
    total_videos: int
    mature_videos: int
    maturing_videos: int
    total_video_views: int
    median_video_views: float | None
    median_core_engagement_rate: float | None
    median_shares_per_1k: float | None
    median_followers_per_1k: float | None
    total_page_snapshots: int
    platforms: list[PlatformOverview]
    null_rates: dict[str, dict[str, float]]


class CrossPlatformVideoEntry(BaseModel):
    platform: Platform
    video_id: str
    title: str
    published_at: datetime
    views: int
    core_engagement_rate: float | None
    shares_per_1k: float | None
    followers_per_1k: float | None
    retention_3s_pct: float | None
    completion_rate_pct: float | None
    maturing: bool
    age_days: float
    relative_views_vs_platform_median: float | None


class CrossPlatformItem(BaseModel):
    content_id: str
    platforms_count: int
    platforms: list[Platform]
    total_views: int
    leader_platform: Platform | None
    relative_spread_ratio: float | None
    entries: list[CrossPlatformVideoEntry]


class CrossPlatformResponse(BaseModel):
    dataset_id: str
    filters: dict[str, Any]
    platform_median_views: dict[str, float | None]
    total_cross_posted: int
    items: list[CrossPlatformItem]


class TrendPoint(BaseModel):
    timestamp: str
    value: float | None
    rolling_median: float | None
    label: str | None = None
    maturing: bool | None = None


class TrendSeries(BaseModel):
    scope: str
    metric: str
    granularity: str
    rolling_window: int
    sample_size_n: int
    slope: float | None
    intercept: float | None
    direction: TrendDirection
    points: list[TrendPoint]


class TrendsResponse(BaseModel):
    dataset_id: str
    filters: dict[str, Any]
    metric: str
    granularity: str
    consolidated: TrendSeries
    by_platform: list[TrendSeries]


class PlatformOutlierBaseline(BaseModel):
    platform: Platform
    eligible_count: int
    log1p_views_median: float | None
    log1p_views_mad: float | None
    core_engagement_median: float | None
    core_engagement_mad: float | None


class OutlierVideoItem(BaseModel):
    content_id: str | None
    platform: Platform
    video_id: str
    title: str
    published_at: datetime
    views: int
    core_engagement_rate: float | None
    age_days: float
    views_modified_z: float | None
    engagement_modified_z: float | None
    outlier_metrics: list[str]
    direction: OutlierDirection


class ExcludedVideoItem(BaseModel):
    content_id: str | None
    platform: Platform
    video_id: str
    title: str
    published_at: datetime
    collected_at: datetime
    views: int
    age_days: float
    maturing: bool
    exclusion_reason: str


class OutliersResponse(BaseModel):
    dataset_id: str
    filters: dict[str, Any]
    threshold_modified_z: float = 2.5
    min_age_days: float = 2.0
    min_views: int = 100
    baselines: list[PlatformOutlierBaseline]
    outliers: list[OutlierVideoItem]
    excluded_maturing: list[ExcludedVideoItem]
    excluded_low_views_count: int


class InsightItem(BaseModel):
    id: str
    type: Literal["platform_affinity", "hook_vs_depth", "top_conversion"]
    title: str
    summary: str
    sample_size_n: int
    evidence: dict[str, Any]


class InsightsResponse(BaseModel):
    dataset_id: str
    filters: dict[str, Any]
    total_insights: int
    insights: list[InsightItem]


class MatchSuggestionsRequest(BaseModel):
    max_date_delta_days: int = Field(default=14, ge=0, le=90)
    max_duration_delta_sec: float = Field(default=3.0, ge=0.0, le=60.0)
    min_confidence: float = Field(default=0.45, ge=0.0, le=1.0)


class MatchCandidateVideo(BaseModel):
    video_id: str
    platform: Platform
    title: str
    published_at: datetime
    duration_sec: float | None
    content_id: str | None


class MatchSuggestionItem(BaseModel):
    source_video: MatchCandidateVideo
    candidate_video: MatchCandidateVideo
    suggested_content_id: str | None
    confidence: float = Field(ge=0.0, le=1.0)
    match_reasons: list[str]
    requires_human_confirmation: bool = True


class MatchSuggestionsResponse(BaseModel):
    dataset_id: str
    unmatched_videos_count: int
    suggestions_count: int
    suggestions: list[MatchSuggestionItem]


class VideoRef(BaseModel):
    platform: Platform
    video_id: str = Field(min_length=1)


class ConfirmedLinkItem(BaseModel):
    platform: Platform
    video_id: str
    content_id: str
    updated_at: datetime


class RejectedPairItem(BaseModel):
    a_platform: Platform
    a_video_id: str
    b_platform: Platform
    b_video_id: str
    rejected_at: datetime


class MatchesResponse(BaseModel):
    dataset_id: str
    confirmed_links: list[ConfirmedLinkItem]
    rejected_pairs: list[RejectedPairItem]


class ConfirmGroupAction(BaseModel):
    content_id: str | None = None
    videos: list[VideoRef] = Field(min_length=1)


class RejectPairAction(BaseModel):
    source: VideoRef
    target: VideoRef


class MatchConfirmationRequest(BaseModel):
    confirm: ConfirmGroupAction | None = None
    reject: RejectPairAction | None = None

    @model_validator(mode="after")
    def _validate_exactly_one_action(self) -> MatchConfirmationRequest:
        if (self.confirm is None) == (self.reject is None):
            raise ValueError("Provide exactly one of 'confirm' or 'reject'.")
        return self


class MatchConfirmationResponse(BaseModel):
    dataset_id: str
    action: Literal["confirm", "reject"]
    content_id: str | None = None
    confirmed_links: list[ConfirmedLinkItem] = Field(default_factory=list)
    rejected_pair: RejectedPairItem | None = None
