import type { Platform } from "../api/types";
import { DS_PLATFORM_ORDER, DS_PLATFORMS } from "./platform";

export interface SegmentedProps {
  selected: Platform[];
  onToggle: (platform: Platform) => void;
  ariaLabel?: string;
}

export function Segmented({
  selected,
  onToggle,
  ariaLabel = "Platform filters",
}: SegmentedProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex shrink-0 items-center gap-1.5"
    >
      {DS_PLATFORM_ORDER.map((platform) => {
        const isSelected = selected.includes(platform);
        const meta = DS_PLATFORMS[platform];
        return (
          <button
            key={platform}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onToggle(platform)}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-2 rounded-[var(--r-sm)] px-3 text-[13px] leading-[18px] font-medium whitespace-nowrap transition-colors cursor-pointer"
            style={{
              backgroundColor: isSelected ? "var(--surface)" : "transparent",
              border: `1px solid ${isSelected ? "var(--line-strong)" : "var(--line)"}`,
              color: isSelected ? "var(--ink)" : "var(--muted)",
              opacity: isSelected ? 1 : 0.72,
            }}
          >
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: meta.cssVar }}
              aria-hidden="true"
            />
            <span>{meta.label}</span>
          </button>
        );
      })}
    </div>
  );
}
