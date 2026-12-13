import type { Platform } from "../api/types";
import { NULL_DISPLAY } from "../lib/format";
import { DS_PLATFORMS } from "./platform";

export interface PlatformBaselineEntry {
  platform: Platform;
  value: number | null;
}

export interface StatDeltaProps {
  /** Overall median across selected platforms (must be > 0 and non-null for % delta). */
  baseline: number | null;
  /** Per-platform values from OverviewResponse.platforms[]. */
  entries: PlatformBaselineEntry[];
}

/**
 * Displays platform-vs-overall-median relative spread ("vs. mediana geral (n = X)").
 * Strictly client-side from existing OverviewResponse.platforms[].
 * - Never invents period-over-period comparisons.
 * - If baseline is null/<=0 or fewer than 2 platforms exist in the filter, renders "—" without arrow or variation label.
 */
export function StatDelta({ baseline, entries }: StatDeltaProps) {
  const validEntries = entries.filter((e) => e.value !== null && Number.isFinite(e.value));
  const hasBaseline = baseline !== null && Number.isFinite(baseline) && baseline > 0;

  if (!hasBaseline || entries.length < 2 || validEntries.length < 2) {
    return (
      <div className="mt-3 border-t pt-2.5" style={{ borderColor: "var(--line)" }}>
        <span className="font-mono-num text-[13px] leading-[18px]" style={{ color: "var(--muted)" }}>
          {NULL_DISPLAY}
        </span>
      </div>
    );
  }

  return (
    <div className="mt-3 border-t pt-2.5" style={{ borderColor: "var(--line)" }}>
      <p className="text-[13px] leading-[16px] font-medium" style={{ color: "var(--muted)" }}>
        vs. mediana geral (n = {validEntries.length})
      </p>
      <ul className="mt-1.5 space-y-1">
        {entries.map((entry) => {
          const meta = DS_PLATFORMS[entry.platform];
          if (entry.value === null || !Number.isFinite(entry.value)) {
            return (
              <li
                key={entry.platform}
                className="flex items-center justify-between gap-2 text-[13px] leading-[18px]"
              >
                <span className="inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: meta.cssVar }}
                    aria-hidden="true"
                  />
                  <span>{meta.shortLabel}</span>
                </span>
                <span className="font-mono-num" style={{ color: "var(--muted)" }}>
                  {NULL_DISPLAY}
                </span>
              </li>
            );
          }

          const pct = Math.round(((entry.value - baseline) / baseline) * 100);
          const isPositive = pct > 0;
          const isNegative = pct < 0;
          const arrow = isPositive ? "▲" : isNegative ? "▼" : "•";
          const sign = isPositive ? "+" : isNegative ? "−" : "";
          const tone = isPositive ? "var(--ok)" : isNegative ? "var(--err)" : "var(--muted)";

          return (
            <li
              key={entry.platform}
              className="flex items-center justify-between gap-2 text-[13px] leading-[18px]"
            >
              <span className="inline-flex items-center gap-1.5" style={{ color: "var(--ink)" }}>
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: meta.cssVar }}
                  aria-hidden="true"
                />
                <span>{meta.shortLabel}</span>
              </span>
              <span className="font-mono-num font-medium" style={{ color: tone }}>
                <span aria-hidden="true">{arrow} </span>
                {sign}
                {Math.abs(pct)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
