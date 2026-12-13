import type { Platform } from "../api/types";
import { DS_PLATFORMS } from "./platform";

export function PlatformIcon({
  platform,
  size = 14,
}: {
  platform: Platform;
  size?: number;
}) {
  const color = DS_PLATFORMS[platform].cssVar;

  if (platform === "tiktok") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M15.5 3.5v10.2a4.3 4.3 0 1 1-3.4-4.2v2.4a1.9 1.9 0 1 0 1.3 1.8V3.5h2.1c.4 2.1 2 3.7 4 4.1v2.2a6.4 6.4 0 0 1-4-1.5"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (platform === "youtube") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2.5"
          y="5"
          width="19"
          height="14"
          rx="3.5"
          stroke={color}
          strokeWidth="2"
        />
        <path d="M10 9.2L15.5 12 10 14.8V9.2Z" fill={color} />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="3.5"
        y="3.5"
        width="17"
        height="17"
        rx="4.5"
        stroke={color}
        strokeWidth="2"
      />
      <circle cx="12" cy="12" r="3.8" stroke={color} strokeWidth="2" />
      <circle cx="17.2" cy="6.8" r="1.2" fill={color} />
    </svg>
  );
}

export interface PlatformBadgeProps {
  platform: Platform;
  compact?: boolean;
}

export function PlatformBadge({ platform, compact = false }: PlatformBadgeProps) {
  const meta = DS_PLATFORMS[platform];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] px-2 py-0.5 text-[13px] leading-[18px] font-medium whitespace-nowrap"
      style={{
        backgroundColor: meta.softVar,
        color: meta.cssVar,
      }}
    >
      <PlatformIcon platform={platform} size={13} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
