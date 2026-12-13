import type { Platform } from "../api/types";

export interface PlatformVisualMeta {
  id: Platform;
  label: string;
  shortLabel: string;
  cssVar: string;
  softVar: string;
  strokeDasharray: string;
}

/**
 * Single source of truth for platform color tokens and non-color line encodings.
 * Color is never the sole signal: always pair with label/icon and distinct dash patterns.
 */
export const DS_PLATFORMS: Record<Platform, PlatformVisualMeta> = {
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TT",
    cssVar: "var(--p-tiktok)",
    softVar: "var(--p-tiktok-soft)",
    strokeDasharray: "0",
  },
  youtube: {
    id: "youtube",
    label: "YouTube Shorts",
    shortLabel: "YT",
    cssVar: "var(--p-youtube)",
    softVar: "var(--p-youtube-soft)",
    strokeDasharray: "6 3",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    shortLabel: "IG",
    cssVar: "var(--p-instagram)",
    softVar: "var(--p-instagram-soft)",
    strokeDasharray: "2 3",
  },
};

export const DS_PLATFORM_ORDER: readonly Platform[] = ["tiktok", "youtube", "instagram"] as const;
