import { motion } from "motion/react";

import type { OverviewResponse } from "../api/types";
import {
  formatCompact,
  formatInt,
  formatPer1k,
  formatPercent,
} from "../lib/format";
import { KpiCard, MaturingBadge, SectionHeader } from "./MotionPrimitives";
import { PlatformBadge } from "./PlatformBadge";

export function OverviewView({ data }: { data: OverviewResponse }) {
  const videoNullEntries = Object.entries(data.null_rates.videos ?? {})
    .filter(([, rate]) => rate > 0)
    .sort((a, b) => b[1] - a[1]);

  const pageNullEntries = Object.entries(data.null_rates.pages ?? {})
    .filter(([, rate]) => rate > 0)
    .sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Overview"
        subtitle="Normalized cross-platform summary. Structural nulls display as — and mature medians exclude videos under 48 hours."
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Total Video Views"
          value={formatCompact(data.total_video_views)}
          sublabel={`${formatInt(data.total_videos)} total videos`}
        />
        <KpiCard
          label="Median Video Views"
          value={formatCompact(data.median_video_views)}
          sublabel="Mature videos median (≥48h)"
        />
        <KpiCard
          label="Median Engagement"
          value={formatPercent(data.median_core_engagement_rate, 2)}
          sublabel="(likes + comments + shares) / views"
        />
        <KpiCard
          label="Median Shares / 1k"
          value={formatPer1k(data.median_shares_per_1k, 2)}
          sublabel="Videos with views ≥ 100"
        />
        <KpiCard
          label="Median Followers / 1k"
          value={formatPer1k(data.median_followers_per_1k, 2)}
          sublabel="Views ≥ 100 & non-null gains"
        />
        <KpiCard
          label="Mature / Maturing"
          value={`${formatInt(data.mature_videos)} / ${formatInt(data.maturing_videos)}`}
          sublabel={`${formatInt(data.total_page_snapshots)} page snapshots`}
          badge={data.maturing_videos > 0 ? <MaturingBadge /> : undefined}
        />
      </div>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-sm font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
            Platform Breakdown
          </h3>
          <span className="text-xs" style={{ color: "var(--ink-faint)" }}>
            Per-platform medians align directly with Cross-Platform normalization
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {data.platforms.map((plat) => (
            <motion.div
              key={plat.platform}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="editorial-card p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <PlatformBadge platform={plat.platform} />
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span style={{ color: "var(--ink-muted)" }}>
                    {formatInt(plat.mature_videos_count)} mature
                  </span>
                  {plat.maturing_videos_count > 0 && (
                    <MaturingBadge />
                  )}
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt style={{ color: "var(--ink-faint)" }}>Median views (mature)</dt>
                  <dd className="font-mono-num mt-0.5 text-base font-semibold">
                    {formatCompact(plat.median_video_views)}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: "var(--ink-faint)" }}>Total video views</dt>
                  <dd className="font-mono-num mt-0.5 text-base font-semibold">
                    {formatCompact(plat.total_video_views)}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: "var(--ink-faint)" }}>Core engagement</dt>
                  <dd className="font-mono-num mt-0.5 text-sm font-medium">
                    {formatPercent(plat.median_core_engagement_rate, 2)}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: "var(--ink-faint)" }}>Shares / 1k</dt>
                  <dd className="font-mono-num mt-0.5 text-sm font-medium">
                    {formatPer1k(plat.median_shares_per_1k, 2)}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: "var(--ink-faint)" }}>Followers / 1k</dt>
                  <dd className="font-mono-num mt-0.5 text-sm font-medium">
                    {formatPer1k(plat.median_followers_per_1k, 2)}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: "var(--ink-faint)" }}>Latest followers</dt>
                  <dd className="font-mono-num mt-0.5 text-sm font-medium">
                    {formatCompact(plat.latest_followers_total)}
                  </dd>
                </div>
              </dl>

              <div
                className="mt-4 flex items-center justify-between border-t pt-3 text-[11px] tabular-nums"
                style={{ borderColor: "var(--hairline)", color: "var(--ink-faint)" }}
              >
                <span>{formatInt(plat.pages_snapshots_count)} page snapshots</span>
                <span>Page views: {formatCompact(plat.total_page_views)}</span>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="editorial-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
              Structural Null Transparency
            </h3>
            <p className="mt-0.5 text-xs" style={{ color: "var(--ink-muted)" }}>
              Columns with missing platform telemetry are kept strictly as null (—), never zeroed.
            </p>
          </div>
          <span className="font-mono-num text-xs" style={{ color: "var(--ink-faint)" }}>
            {videoNullEntries.length} video cols · {pageNullEntries.length} page cols with nulls
          </span>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <p
              className="mb-2 text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "var(--ink-faint)" }}
            >
              videos.csv
            </p>
            <div className="flex flex-wrap gap-1.5">
              {videoNullEntries.length === 0 ? (
                <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  No null values in filtered video rows.
                </span>
              ) : (
                videoNullEntries.map(([col, rate]) => (
                  <span
                    key={col}
                    className="editorial-subcard font-mono-num px-2.5 py-1 text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {col}: <strong style={{ color: "var(--ink)" }}>{(rate * 100).toFixed(0)}%</strong>
                  </span>
                ))
              )}
            </div>
          </div>

          <div>
            <p
              className="mb-2 text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "var(--ink-faint)" }}
            >
              pages.csv
            </p>
            <div className="flex flex-wrap gap-1.5">
              {pageNullEntries.length === 0 ? (
                <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  No null values in filtered page snapshots.
                </span>
              ) : (
                pageNullEntries.map(([col, rate]) => (
                  <span
                    key={col}
                    className="editorial-subcard font-mono-num px-2.5 py-1 text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {col}: <strong style={{ color: "var(--ink)" }}>{(rate * 100).toFixed(0)}%</strong>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
