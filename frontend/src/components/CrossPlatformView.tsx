import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Search, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { CrossPlatformResponse } from "../api/types";
import {
  formatCompact,
  formatDateShort,
  formatMultiplier,
  formatPer1k,
  formatPercent,
  PLATFORM_META,
} from "../lib/format";
import { MaturingBadge, SectionHeader } from "./MotionPrimitives";
import { PlatformBadge } from "./PlatformBadge";

interface CrossPlatformViewProps {
  data: CrossPlatformResponse;
  minPlatforms: number;
  onMinPlatformsChange: (val: number) => void;
}

export function CrossPlatformView({
  data,
  minPlatforms,
  onMinPlatformsChange,
}: CrossPlatformViewProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return data.items;
    }
    return data.items.filter(
      (item) =>
        item.content_id.toLowerCase().includes(q) ||
        item.entries.some((e) => e.title.toLowerCase().includes(q)),
    );
  }, [data.items, query]);

  const activeItem = useMemo(() => {
    if (filteredItems.length === 0) {
      return null;
    }
    return filteredItems.find((i) => i.content_id === selectedId) ?? filteredItems[0] ?? null;
  }, [filteredItems, selectedId]);

  const retentionChartData = useMemo(() => {
    if (!activeItem) {
      return [];
    }
    return activeItem.entries
      .filter((e) => e.retention_3s_pct !== null || e.completion_rate_pct !== null)
      .map((e) => ({
        platform: PLATFORM_META[e.platform].label,
        retention_3s_pct: e.retention_3s_pct,
        completion_rate_pct: e.completion_rate_pct,
      }));
  }, [activeItem]);

  const maxRetentionValue = useMemo(() => {
    const vals = retentionChartData.flatMap((d) => [
      d.retention_3s_pct ?? 0,
      d.completion_rate_pct ?? 0,
    ]);
    const top = Math.max(100, ...vals);
    return Math.ceil(top / 10) * 10;
  }, [retentionChartData]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Cross-Platform Comparison"
        subtitle="Compare the same content_id normalized against each platform's mature median views. Retention >100% reflects replays and is never clamped."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: "var(--ink-faint)" }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title or content_id…"
                aria-label="Search cross-platform videos"
                className="rounded-md py-1.5 pr-3 pl-8 text-xs outline-none"
                style={{
                  backgroundColor: "var(--surface)",
                  border: "1px solid var(--hairline-strong)",
                  color: "var(--ink)",
                }}
              />
            </div>

            <div
              className="inline-flex items-center rounded-md p-0.5 text-xs"
              style={{
                backgroundColor: "var(--surface-subtle)",
                border: "1px solid var(--hairline)",
              }}
              role="group"
              aria-label="Minimum platforms"
            >
              {[1, 2, 3].map((n) => {
                const active = minPlatforms === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onMinPlatformsChange(n)}
                    className="relative rounded px-2.5 py-1 font-medium transition-colors"
                    style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
                  >
                    {active && (
                      <motion.span
                        layoutId="min-platforms-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline-strong)",
                        }}
                      />
                    )}
                    <span className="relative z-10 tabular-nums">≥{n} plat</span>
                  </button>
                );
              })}
            </div>
          </div>
        }
      />

      {filteredItems.length === 0 ? (
        <div className="editorial-card p-8 text-center text-sm" style={{ color: "var(--ink-muted)" }}>
          No cross-posted videos match the current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="editorial-card overflow-hidden lg:col-span-5">
            <div
              className="flex items-center justify-between border-b px-4 py-2.5 text-xs font-medium"
              style={{ borderColor: "var(--hairline)", color: "var(--ink-muted)" }}
            >
              <span>Cross-posted content ({filteredItems.length})</span>
              <span>Sorted by spread ratio</span>
            </div>
            <div className="max-h-[560px] divide-y overflow-y-auto" style={{ borderColor: "var(--hairline)" }}>
              {filteredItems.map((item) => {
                const isSelected = activeItem?.content_id === item.content_id;
                const leadTitle = item.entries[0]?.title ?? item.content_id;
                return (
                  <button
                    key={item.content_id}
                    type="button"
                    onClick={() => setSelectedId(item.content_id)}
                    className="w-full px-4 py-3 text-left transition-colors"
                    style={{
                      backgroundColor: isSelected ? "var(--surface-subtle)" : "transparent",
                      borderColor: "var(--hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono-num text-xs font-semibold"
                        style={{ color: "var(--accent)" }}
                      >
                        {item.content_id}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.leader_platform && (
                          <PlatformBadge platform={item.leader_platform} compact />
                        )}
                        <span
                          className="font-mono-num rounded px-1.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: "var(--surface)",
                            border: "1px solid var(--hairline)",
                            color: "var(--ink)",
                          }}
                        >
                          {formatMultiplier(item.relative_spread_ratio)} spread
                        </span>
                      </div>
                    </div>
                    <p
                      className="mt-1 truncate text-sm font-medium"
                      style={{ color: "var(--ink)" }}
                    >
                      {leadTitle}
                    </p>
                    <div
                      className="mt-1.5 flex items-center justify-between text-xs tabular-nums"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      <span>{formatCompact(item.total_views)} combined views</span>
                      <span>{item.platforms.join(" · ")}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {activeItem && (
            <div className="space-y-4 lg:col-span-7">
              <div className="editorial-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="font-mono-num text-sm font-semibold"
                        style={{ color: "var(--accent)" }}
                      >
                        {activeItem.content_id}
                      </span>
                      {activeItem.leader_platform && (
                        <PlatformBadge platform={activeItem.leader_platform} />
                      )}
                    </div>
                    <p className="mt-1 text-xs" style={{ color: "var(--ink-muted)" }}>
                      Combined views:{" "}
                      <strong className="font-mono-num" style={{ color: "var(--ink)" }}>
                        {formatCompact(activeItem.total_views)}
                      </strong>{" "}
                      · Relative spread:{" "}
                      <strong className="font-mono-num" style={{ color: "var(--ink)" }}>
                        {formatMultiplier(activeItem.relative_spread_ratio)}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr
                        className="border-b text-[11px] uppercase tracking-wider"
                        style={{ borderColor: "var(--hairline)", color: "var(--ink-faint)" }}
                      >
                        <th className="py-2 pr-3 font-medium">Platform &amp; Title</th>
                        <th className="px-2 py-2 text-right font-medium">Views</th>
                        <th className="px-2 py-2 text-right font-medium">vs Med</th>
                        <th className="px-2 py-2 text-right font-medium">Eng %</th>
                        <th className="px-2 py-2 text-right font-medium">Sh/1k</th>
                        <th className="px-2 py-2 text-right font-medium">Fol/1k</th>
                        <th className="px-2 py-2 text-right font-medium">Ret 3s</th>
                        <th className="py-2 pl-2 text-right font-medium">Comp %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: "var(--hairline)" }}>
                      {activeItem.entries.map((entry) => {
                        const isReplay =
                          entry.retention_3s_pct !== null && entry.retention_3s_pct > 100;
                        return (
                          <tr key={`${entry.platform}-${entry.video_id}`}>
                            <td className="py-3 pr-3 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <PlatformBadge platform={entry.platform} compact />
                                <span
                                  className="font-mono-num text-[11px]"
                                  style={{ color: "var(--ink-faint)" }}
                                >
                                  {formatDateShort(entry.published_at)}
                                </span>
                                {entry.maturing && <MaturingBadge ageDays={entry.age_days} />}
                              </div>
                              <p
                                className="mt-1 max-w-[240px] text-xs font-medium leading-snug"
                                style={{ color: "var(--ink)" }}
                              >
                                {entry.title}
                              </p>
                            </td>
                            <td className="font-mono-num px-2 py-3 text-right align-top font-semibold">
                              {formatCompact(entry.views)}
                            </td>
                            <td className="font-mono-num px-2 py-3 text-right align-top font-medium">
                              {formatMultiplier(entry.relative_views_vs_platform_median)}
                            </td>
                            <td className="font-mono-num px-2 py-3 text-right align-top">
                              {formatPercent(entry.core_engagement_rate, 2)}
                            </td>
                            <td className="font-mono-num px-2 py-3 text-right align-top">
                              {formatPer1k(entry.shares_per_1k, 1)}
                            </td>
                            <td className="font-mono-num px-2 py-3 text-right align-top">
                              {formatPer1k(entry.followers_per_1k, 1)}
                            </td>
                            <td className="font-mono-num px-2 py-3 text-right align-top">
                              <div className="inline-flex flex-col items-end">
                                <span>{formatPercent(entry.retention_3s_pct, 1)}</span>
                                {isReplay && (
                                  <span
                                    className="mt-0.5 inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium"
                                    style={{
                                      backgroundColor: "var(--accent-soft)",
                                      color: "var(--accent)",
                                    }}
                                    title="Retention above 100% reflects instant replays in the first 3 seconds."
                                  >
                                    <Sparkles className="h-2.5 w-2.5" />
                                    Replay
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="font-mono-num py-3 pl-2 text-right align-top">
                              {formatPercent(entry.completion_rate_pct, 1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="editorial-card p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3
                      className="text-sm font-semibold tracking-tight"
                      style={{ color: "var(--ink)" }}
                    >
                      3s Retention vs. Completion Rate
                    </h3>
                    <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                      Auto-scaled axis preserves replay retention &gt;100%. Platforms with null
                      telemetry are omitted rather than plotted as 0.
                    </p>
                  </div>
                  <span className="font-mono-num text-[11px]" style={{ color: "var(--ink-faint)" }}>
                    Axis max: {maxRetentionValue}%
                  </span>
                </div>

                {retentionChartData.length === 0 ? (
                  <p className="py-6 text-center text-xs" style={{ color: "var(--ink-muted)" }}>
                    Retention and completion telemetry are null (—) across all entries for this
                    content_id.
                  </p>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={retentionChartData}
                        margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--hairline)" />
                        <XAxis
                          dataKey="platform"
                          tick={{ fill: "var(--ink-muted)", fontSize: 12 }}
                        />
                        <YAxis
                          domain={[0, maxRetentionValue]}
                          tickFormatter={(v: number) => `${v}%`}
                          tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                        />
                        <Tooltip
                          formatter={(val: unknown, name: string) => {
                            const num = typeof val === "number" ? val : null;
                            const label =
                              name === "retention_3s_pct"
                                ? "3s Retention (replays >100%)"
                                : "Completion Rate";
                            return [formatPercent(num, 1), label];
                          }}
                        />
                        <ReferenceLine
                          y={100}
                          stroke="var(--hairline-strong)"
                          strokeDasharray="4 4"
                          label={{
                            value: "100%",
                            position: "insideTopRight",
                            fill: "var(--ink-faint)",
                            fontSize: 11,
                          }}
                        />
                        <Bar
                          dataKey="retention_3s_pct"
                          name="retention_3s_pct"
                          fill="var(--accent)"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="completion_rate_pct"
                          name="completion_rate_pct"
                          fill="var(--platform-instagram)"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
