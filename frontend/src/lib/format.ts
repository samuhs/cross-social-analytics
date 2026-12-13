import type { Platform } from "../api/types";

export const NULL_DISPLAY = "—";

export const EMPTY_IMPORT_GUARD_MESSAGE =
  "Nenhuma linha reconhecida no arquivo — verifique o formato/mapeamento";

export const CANONICAL_VIDEO_FIELD_OPTIONS: { value: string; label: string; required?: boolean }[] =
  [
    { value: "ignore", label: "ignore (skip column)" },
    { value: "platform", label: "platform *", required: true },
    { value: "video_id", label: "video_id *", required: true },
    { value: "title", label: "title *", required: true },
    { value: "published_at", label: "published_at *", required: true },
    { value: "collected_at", label: "collected_at *", required: true },
    { value: "views", label: "views *", required: true },
    { value: "likes", label: "likes *", required: true },
    { value: "comments", label: "comments *", required: true },
    { value: "shares", label: "shares *", required: true },
    { value: "content_id", label: "content_id" },
    { value: "duration_sec", label: "duration_sec" },
    { value: "saves", label: "saves" },
    { value: "reposts", label: "reposts" },
    { value: "followers_gained", label: "followers_gained" },
    { value: "unique_viewers", label: "unique_viewers" },
    { value: "avg_watch_time_sec", label: "avg_watch_time_sec" },
    { value: "completion_rate_pct", label: "completion_rate_pct" },
    { value: "retention_3s_pct", label: "retention_3s_pct" },
    { value: "retention_5s_pct", label: "retention_5s_pct" },
    { value: "retention_30s_pct", label: "retention_30s_pct" },
    { value: "stayed_to_watch_pct", label: "stayed_to_watch_pct" },
    { value: "watch_time_hours", label: "watch_time_hours" },
    { value: "audience_viewers", label: "audience_viewers" },
    { value: "engaged_accounts", label: "engaged_accounts" },
    { value: "url", label: "url" },
  ];

export const SAMPLE_PREVIEW_COLUMNS = [
  "platform",
  "video_id",
  "title",
  "published_at",
  "collected_at",
  "views",
  "likes",
  "comments",
  "shares",
  "saves",
  "duration_sec",
  "retention_3s_pct",
] as const;

export const ALL_PLATFORMS: readonly Platform[] = ["tiktok", "youtube", "instagram"] as const;

export const VIDEO_METRICS: { value: string; label: string }[] = [
  { value: "views", label: "Views (cumulative)" },
  { value: "core_engagement_rate", label: "Core Engagement (%)" },
  { value: "shares_per_1k", label: "Shares / 1k" },
  { value: "followers_per_1k", label: "Followers / 1k" },
  { value: "retention_3s_pct", label: "3s Retention (%)" },
  { value: "completion_rate_pct", label: "Completion Rate (%)" },
  { value: "likes", label: "Likes" },
  { value: "shares", label: "Shares" },
];

export const PAGE_METRICS: { value: string; label: string }[] = [
  { value: "views", label: "Page Views" },
  { value: "followers_total", label: "Total Followers" },
  { value: "followers_net", label: "Net Followers" },
  { value: "core_engagement_rate", label: "Core Engagement (%)" },
  { value: "watch_time_hours", label: "Watch Time (h)" },
  { value: "impressions", label: "Impressions" },
  { value: "ctr_pct", label: "CTR (%)" },
];

export const PLATFORM_META: Record<
  Platform,
  {
    label: string;
    shortLabel: string;
    color: string;
    cssVar: string;
    bgTint: string;
  }
> = {
  tiktok: {
    label: "TikTok",
    shortLabel: "TT",
    color: "#0d9488",
    cssVar: "var(--platform-tiktok)",
    bgTint: "rgba(13, 148, 136, 0.12)",
  },
  youtube: {
    label: "YouTube Shorts",
    shortLabel: "YT",
    color: "#dc2626",
    cssVar: "var(--platform-youtube)",
    bgTint: "rgba(220, 38, 38, 0.12)",
  },
  instagram: {
    label: "Instagram",
    shortLabel: "IG",
    color: "#ea580c",
    cssVar: "var(--platform-instagram)",
    bgTint: "rgba(234, 88, 12, 0.12)",
  },
};

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  return Math.round(value).toLocaleString("en-US");
}

export function formatSignedInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  const rounded = Math.round(value);
  if (rounded > 0) {
    return `+${rounded.toLocaleString("en-US")}`;
  }
  return rounded.toLocaleString("en-US");
}

export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 10_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`;
  }
  return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(1);
}

/**
 * Format percentage without EVER clamping above 100% (YouTube Shorts replay retention > 100%).
 */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  return `${value.toFixed(digits)}%`;
}

export function formatPer1k(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  return value.toFixed(digits);
}

export function formatMultiplier(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  return `${value.toFixed(digits)}×`;
}

export function formatZScore(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) {
    return NULL_DISPLAY;
  }
  const datePart = iso.slice(0, 10);
  const parts = datePart.split("-");
  if (parts.length !== 3) {
    return datePart;
  }
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const monthIdx = Number(parts[1]) - 1;
  const month = months[monthIdx] ?? parts[1];
  return `${month} ${Number(parts[2])}`;
}

export function formatMetricValue(metric: string, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NULL_DISPLAY;
  }
  if (metric.endsWith("_pct") || metric === "core_engagement_rate") {
    return formatPercent(value, 2);
  }
  if (metric.endsWith("_per_1k")) {
    return formatPer1k(value, 2);
  }
  if (metric === "watch_time_hours" || metric === "avg_watch_time_sec") {
    return value.toFixed(1);
  }
  return formatCompact(value);
}
