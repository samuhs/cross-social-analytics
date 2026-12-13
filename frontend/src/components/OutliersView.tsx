import { ArrowDownRight, ArrowUpRight, ShieldAlert } from "lucide-react";

import type { OutliersResponse } from "../api/types";
import {
  formatCompact,
  formatDateShort,
  formatInt,
  formatPercent,
  formatZScore,
} from "../lib/format";
import { MaturingBadge, SectionHeader } from "./MotionPrimitives";
import { PlatformBadge } from "./PlatformBadge";

export function OutliersView({ data }: { data: OutliersResponse }) {
  return (
    <div className="space-y-6">
      <SectionHeader
        title="Outliers & Maturing Watch"
        subtitle={`Per-platform MAD Modified Z-score (|M| ≥ ${data.threshold_modified_z}) on log1p(views) and core engagement. Strictly evaluates mature videos (≥${data.min_age_days}d) with views ≥ ${data.min_views}.`}
      />

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {data.baselines.map((base) => (
          <div key={base.platform} className="editorial-card p-4">
            <div className="flex items-center justify-between gap-2">
              <PlatformBadge platform={base.platform} />
              <span className="font-mono-num text-xs" style={{ color: "var(--ink-faint)" }}>
                n = {base.eligible_count} eligible
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt style={{ color: "var(--ink-faint)" }}>log1p(views) med / MAD</dt>
                <dd className="font-mono-num mt-0.5 font-medium">
                  {base.log1p_views_median?.toFixed(2) ?? "—"} /{" "}
                  {base.log1p_views_mad?.toFixed(2) ?? "—"}
                </dd>
              </div>
              <div>
                <dt style={{ color: "var(--ink-faint)" }}>Eng % med / MAD</dt>
                <dd className="font-mono-num mt-0.5 font-medium">
                  {base.core_engagement_median?.toFixed(2) ?? "—"} /{" "}
                  {base.core_engagement_mad?.toFixed(2) ?? "—"}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      <section className="editorial-card overflow-hidden">
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3"
          style={{ borderColor: "var(--hairline)" }}
        >
          <h3 className="text-sm font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
            Flagged Outliers ({data.outliers.length})
          </h3>
          <span className="font-mono-num text-xs" style={{ color: "var(--ink-faint)" }}>
            Excluded low-view videos (&lt;{data.min_views} views):{" "}
            {formatInt(data.excluded_low_views_count)}
          </span>
        </div>

        {data.outliers.length === 0 ? (
          <p className="p-6 text-center text-sm" style={{ color: "var(--ink-muted)" }}>
            No mature videos crossed |M| ≥ {data.threshold_modified_z} in the active filter slice.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr
                  className="border-b text-[11px] uppercase tracking-wider"
                  style={{ borderColor: "var(--hairline)", color: "var(--ink-faint)" }}
                >
                  <th className="py-2.5 pr-3 pl-5 font-medium">Video</th>
                  <th className="px-3 py-2.5 font-medium">Direction</th>
                  <th className="px-3 py-2.5 text-right font-medium">Views</th>
                  <th className="px-3 py-2.5 text-right font-medium">Eng %</th>
                  <th className="px-3 py-2.5 text-right font-medium">Views M-Z</th>
                  <th className="px-3 py-2.5 text-right font-medium">Eng M-Z</th>
                  <th className="py-2.5 pr-5 pl-3 font-medium">Trigger</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--hairline)" }}>
                {data.outliers.map((item) => {
                  const isHigh = item.direction === "high";
                  return (
                    <tr key={`${item.platform}-${item.video_id}`}>
                      <td className="py-3 pr-3 pl-5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PlatformBadge platform={item.platform} compact />
                          {item.content_id && (
                            <span
                              className="font-mono-num text-[11px] font-semibold"
                              style={{ color: "var(--accent)" }}
                            >
                              {item.content_id}
                            </span>
                          )}
                          <span className="font-mono-num text-[11px]" style={{ color: "var(--ink-faint)" }}>
                            {formatDateShort(item.published_at)}
                          </span>
                        </div>
                        <p className="mt-1 font-medium" style={{ color: "var(--ink)" }}>
                          {item.title}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium capitalize"
                          style={{
                            backgroundColor: isHigh
                              ? "var(--emerald-soft)"
                              : "var(--crimson-soft)",
                            color: isHigh ? "var(--emerald)" : "var(--crimson)",
                          }}
                        >
                          {isHigh ? (
                            <ArrowUpRight className="h-3 w-3" />
                          ) : (
                            <ArrowDownRight className="h-3 w-3" />
                          )}
                          {item.direction}
                        </span>
                      </td>
                      <td className="font-mono-num px-3 py-3 text-right font-semibold">
                        {formatCompact(item.views)}
                      </td>
                      <td className="font-mono-num px-3 py-3 text-right">
                        {formatPercent(item.core_engagement_rate, 2)}
                      </td>
                      <td className="font-mono-num px-3 py-3 text-right font-semibold">
                        {formatZScore(item.views_modified_z)}
                      </td>
                      <td className="font-mono-num px-3 py-3 text-right font-semibold">
                        {formatZScore(item.engagement_modified_z)}
                      </td>
                      <td className="py-3 pr-5 pl-3">
                        <div className="flex flex-wrap gap-1">
                          {item.outlier_metrics.map((m) => (
                            <span
                              key={m}
                              className="editorial-subcard font-mono-num px-1.5 py-0.5 text-[10px]"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="editorial-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" style={{ color: "var(--amber)" }} />
            <h3 className="text-sm font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
              Maturing Videos Excluded (&lt; 48h)
            </h3>
          </div>
          <span className="font-mono-num text-xs" style={{ color: "var(--amber)" }}>
            {data.excluded_maturing.length} shielded from outlier scoring
          </span>
        </div>

        {data.excluded_maturing.length === 0 ? (
          <p className="mt-3 text-xs" style={{ color: "var(--ink-muted)" }}>
            All filtered videos are at least 48 hours old.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {data.excluded_maturing.map((vid) => (
              <div
                key={`${vid.platform}-${vid.video_id}`}
                className="editorial-subcard flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PlatformBadge platform={vid.platform} compact />
                    <MaturingBadge ageDays={vid.age_days} />
                    {vid.content_id && (
                      <span
                        className="font-mono-num text-[11px]"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {vid.content_id}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs font-medium" style={{ color: "var(--ink)" }}>
                    {vid.title}
                  </p>
                </div>
                <div className="font-mono-num text-right text-xs">
                  <p className="font-semibold" style={{ color: "var(--ink)" }}>
                    {formatCompact(vid.views)} views
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
                    {vid.exclusion_reason}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
