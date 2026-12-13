export type Platform = "tiktok" | "youtube" | "instagram";
export type TrendDirection = "up" | "flat" | "down" | "insufficient_data";
export type OutlierDirection = "high" | "low";
export type Granularity = "video" | "page" | "weekly" | "daily";
export type InsightType = "platform_affinity" | "hook_vs_depth" | "top_conversion";

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  datasets_loaded: number;
}

export interface DatasetSummary {
  dataset_id: string;
  name: string;
  created_at: string;
  updated_at?: string;
  pages_row_count: number;
  videos_row_count: number;
  unique_videos?: number;
  raw_observations?: number;
  snapshot_dates?: string[];
  platforms: Platform[];
  is_demo: boolean;
}

export interface DatasetListResponse {
  datasets: DatasetSummary[];
}

export interface DeleteDatasetResponse {
  deleted: boolean;
  dataset_id: string;
}

export interface ValidationErrorItem {
  file: string;
  row: number | null;
  column: string | null;
  message: string;
}

export interface ImportWarningItem {
  row: number | null;
  column: string | null;
  message: string;
}

export interface UploadResponse {
  dataset_id: string;
  name: string;
  pages_row_count: number;
  videos_row_count: number;
  validation_errors: ValidationErrorItem[];
  null_rates: Record<string, Record<string, number>>;
}

export interface ImportPreviewResponse {
  detected_format: "csv" | "json";
  source_columns: string[];
  inferred_mapping: Record<string, string>;
  sample_rows: Record<string, unknown>[];
  total_rows: number;
  valid_rows: number;
  pages_total_rows: number;
  pages_valid_rows: number;
  null_counts: Record<string, number>;
  warnings: ImportWarningItem[];
  errors: ValidationErrorItem[];
}

export interface ImportCommitResponse {
  dataset_id: string;
  name: string;
  raw_rows_processed: number;
  snapshots_upserted: number;
  unique_videos: number;
  overlap_videos_updated: number;
  pages_upserted: number;
  warnings: ImportWarningItem[];
  errors: ValidationErrorItem[];
}

export interface SnapshotHistoryPoint {
  collected_at: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  age_days: number;
  maturing: boolean;
}

export interface SnapshotEvolutionItem {
  platform: Platform;
  video_id: string;
  title: string;
  content_id: string | null;
  snapshot_count: number;
  prev_collected_at: string;
  latest_collected_at: string;
  prev_views: number;
  latest_views: number;
  delta_views: number;
  delta_days: number;
  history: SnapshotHistoryPoint[];
}

export interface SnapshotEvolutionResponse {
  dataset_id: string;
  total_tracked_videos: number;
  items: SnapshotEvolutionItem[];
}

export interface PlatformOverview {
  platform: Platform;
  videos_count: number;
  mature_videos_count: number;
  maturing_videos_count: number;
  total_video_views: number;
  median_video_views: number | null;
  median_core_engagement_rate: number | null;
  median_shares_per_1k: number | null;
  median_followers_per_1k: number | null;
  pages_snapshots_count: number;
  latest_followers_total: number | null;
  total_page_views: number | null;
}

export interface OverviewResponse {
  dataset_id: string;
  filters: {
    platforms: Platform[] | null;
    date_from: string | null;
    date_to: string | null;
  };
  total_videos: number;
  mature_videos: number;
  maturing_videos: number;
  total_video_views: number;
  median_video_views: number | null;
  median_core_engagement_rate: number | null;
  median_shares_per_1k: number | null;
  median_followers_per_1k: number | null;
  total_page_snapshots: number;
  platforms: PlatformOverview[];
  null_rates: {
    pages?: Record<string, number>;
    videos?: Record<string, number>;
  };
}

export interface CrossPlatformVideoEntry {
  platform: Platform;
  video_id: string;
  title: string;
  published_at: string;
  views: number;
  core_engagement_rate: number | null;
  shares_per_1k: number | null;
  followers_per_1k: number | null;
  retention_3s_pct: number | null;
  completion_rate_pct: number | null;
  maturing: boolean;
  age_days: number;
  relative_views_vs_platform_median: number | null;
}

export interface CrossPlatformItem {
  content_id: string;
  platforms_count: number;
  platforms: Platform[];
  total_views: number;
  leader_platform: Platform | null;
  relative_spread_ratio: number | null;
  entries: CrossPlatformVideoEntry[];
}

export interface CrossPlatformResponse {
  dataset_id: string;
  filters: {
    platforms: Platform[] | null;
    date_from: string | null;
    date_to: string | null;
    min_platforms: number;
  };
  platform_median_views: Record<string, number | null>;
  total_cross_posted: number;
  items: CrossPlatformItem[];
}

export interface TrendPoint {
  timestamp: string;
  value: number | null;
  rolling_median: number | null;
  label: string | null;
  maturing: boolean | null;
}

export interface TrendSeries {
  scope: string;
  metric: string;
  granularity: string;
  rolling_window: number;
  sample_size_n: number;
  slope: number | null;
  intercept: number | null;
  direction: TrendDirection;
  points: TrendPoint[];
}

export interface TrendsResponse {
  dataset_id: string;
  filters: {
    platforms: Platform[] | null;
  };
  metric: string;
  granularity: string;
  consolidated: TrendSeries;
  by_platform: TrendSeries[];
}

export interface PlatformOutlierBaseline {
  platform: Platform;
  eligible_count: number;
  log1p_views_median: number | null;
  log1p_views_mad: number | null;
  core_engagement_median: number | null;
  core_engagement_mad: number | null;
}

export interface OutlierVideoItem {
  content_id: string | null;
  platform: Platform;
  video_id: string;
  title: string;
  published_at: string;
  views: number;
  core_engagement_rate: number | null;
  age_days: number;
  views_modified_z: number | null;
  engagement_modified_z: number | null;
  outlier_metrics: string[];
  direction: OutlierDirection;
}

export interface ExcludedVideoItem {
  content_id: string | null;
  platform: Platform;
  video_id: string;
  title: string;
  published_at: string;
  collected_at: string;
  views: number;
  age_days: number;
  maturing: boolean;
  exclusion_reason: string;
}

export interface OutliersResponse {
  dataset_id: string;
  filters: {
    platforms: Platform[] | null;
  };
  threshold_modified_z: number;
  min_age_days: number;
  min_views: number;
  baselines: PlatformOutlierBaseline[];
  outliers: OutlierVideoItem[];
  excluded_maturing: ExcludedVideoItem[];
  excluded_low_views_count: number;
}

export interface InsightItem {
  id: string;
  type: InsightType;
  title: string;
  summary: string;
  sample_size_n: number;
  evidence: Record<string, unknown>;
}

export interface InsightsResponse {
  dataset_id: string;
  filters: {
    platforms: Platform[] | null;
  };
  total_insights: number;
  insights: InsightItem[];
}

export interface MatchSuggestionsRequest {
  max_date_delta_days: number;
  max_duration_delta_sec: number;
  min_confidence: number;
}

export interface MatchCandidateVideo {
  video_id: string;
  platform: Platform;
  title: string;
  published_at: string;
  duration_sec: number | null;
  content_id: string | null;
}

export interface MatchSuggestionItem {
  source_video: MatchCandidateVideo;
  candidate_video: MatchCandidateVideo;
  suggested_content_id: string | null;
  confidence: number;
  match_reasons: string[];
  requires_human_confirmation: boolean;
}

export interface MatchSuggestionsResponse {
  dataset_id: string;
  unmatched_videos_count: number;
  suggestions_count: number;
  suggestions: MatchSuggestionItem[];
}

export interface VideoRef {
  platform: Platform;
  video_id: string;
}

export interface ConfirmedLinkItem {
  platform: Platform;
  video_id: string;
  content_id: string;
  updated_at: string;
}

export interface RejectedPairItem {
  a_platform: Platform;
  a_video_id: string;
  b_platform: Platform;
  b_video_id: string;
  rejected_at: string;
}

export interface MatchesResponse {
  dataset_id: string;
  confirmed_links: ConfirmedLinkItem[];
  rejected_pairs: RejectedPairItem[];
}

export interface MatchConfirmationRequest {
  confirm?: {
    content_id?: string | null;
    videos: VideoRef[];
  };
  reject?: {
    source: VideoRef;
    target: VideoRef;
  };
}

export interface MatchConfirmationResponse {
  dataset_id: string;
  action: "confirm" | "reject";
  content_id?: string | null;
  confirmed_links: ConfirmedLinkItem[];
  rejected_pair?: RejectedPairItem | null;
}

export interface GlobalFilterState {
  platforms: Platform[];
  dateFrom: string;
  dateTo: string;
}
