import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Minus, TrendingDown, TrendingUp } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { Granularity, TrendDirection, TrendSeries, TrendsResponse } from "../api/types";
import {
  formatDateShort,
  formatMetricValue,
  PAGE_METRICS,
  PLATFORM_META,
  VIDEO_METRICS,
} from "../lib/format";
import { SectionHeader } from "./MotionPrimitives";
import { PlatformBadge } from "./PlatformBadge";

const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: "video", label: "Video" },
  { value: "page", label: "Page" },
  { value: "weekly", label: "Weekly" },
  { value: "daily", label: "Daily" },
];

export function TrendDirectionBadge({
  direction,
  sampleSize,
}: {
  direction: TrendDirection;
  sampleSize: number;
}) {
  if (direction === "insufficient_data") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium tabular-nums"
        style={{
          backgroundColor: "var(--surface-subtle)",
          border: "1px solid var(--hairline-strong)",
          color: "var(--ink-muted)",
        }}
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        <span>Insufficient data (n &lt; 5)</span>
      </span>
    );
  }

  if (direction === "up") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium tabular-nums"
        style={{ backgroundColor: "var(--emerald-soft)", color: "var(--emerald)" }}
      >
        <TrendingUp className="h-3.5 w-3.5" />
        <span>Up (n = {sampleSize})</span>
      </span>
    );
  }

  if (direction === "down") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium tabular-nums"
        style={{ backgroundColor: "var(--crimson-soft)", color: "var(--crimson)" }}
      >
        <TrendingDown className="h-3.5 w-3.5" />
        <span>Down (n = {sampleSize})</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium tabular-nums"
      style={{
        backgroundColor: "var(--surface-subtle)",
        color: "var(--ink-muted)",
      }}
    >
      <Minus className="h-3.5 w-3.5" />
      <span>Flat (n = {sampleSize})</span>
    </span>
  );
}

interface TrendsViewProps {
  data: TrendsResponse;
  metric: string;
  granularity: Granularity;
  onMetricChange: (metric: string) => void;
  onGranularityChange: (granularity: Granularity) => void;
}

interface ChartDatum {
  label: string;
  timestamp: string;
  value: number | null;
  rolling_median: number | null;
  theil_sen: number | null;
  maturing: boolean;
}

function buildChartRows(series: TrendSeries, excludeMaturingFromFit: boolean): ChartDatum[] {
  let fitIndex = 0;
  return series.points.map((pt) => {
    const isMaturing = pt.maturing === true;
    let theilVal: number | null = null;

    if (series.slope !== null && series.intercept !== null) {
      if (excludeMaturingFromFit && isMaturing) {
        theilVal = null;
      } else if (pt.value !== null) {
        theilVal = Number((series.intercept + series.slope * fitIndex).toFixed(4));
        fitIndex += 1;
      }
    }

    return {
      label: pt.label ? `${formatDateShort(pt.timestamp)} (${pt.label})` : formatDateShort(pt.timestamp),
      timestamp: pt.timestamp,
      value: pt.value,
      rolling_median: pt.rolling_median,
      theil_sen: theilVal,
      maturing: isMaturing,
    };
  });
}

function renderRawDot(props: {
  cx?: number;
  cy?: number;
  payload?: ChartDatum;
  index?: number;
}) {
  const { cx, cy, payload, index } = props;
  if (cx === undefined || cy === undefined || !payload || payload.value === null) {
    return <g key={`empty-${index ?? 0}`} />;
  }
  if (payload.maturing) {
    return (
      <circle
        key={`maturing-${index ?? 0}`}
        cx={cx}
        cy={cy}
        r={5}
        fill="var(--surface)"
        stroke="var(--amber)"
        strokeWidth={2}
      />
    );
  }
  return (
    <circle
      key={`mature-${index ?? 0}`}
      cx={cx}
      cy={cy}
      r={3}
      fill="var(--ink-muted)"
      stroke="none"
    />
  );
}

export function TrendsView({
  data,
  metric,
  granularity,
  onMetricChange,
  onGranularityChange,
}: TrendsViewProps) {
  const [selectedScope, setSelectedScope] = useState<string>("consolidated");

  const metricOptions =
    granularity === "video" ? VIDEO_METRICS : PAGE_METRICS;

  const activeSeries = useMemo(() => {
    if (selectedScope === "consolidated") {
      return data.consolidated;
    }
    return data.by_platform.find((s) => s.scope === selectedScope) ?? data.consolidated;
  }, [data, selectedScope]);

  const excludeMaturing = granularity === "video" && metric === "views";
  const chartRows = useMemo(
    () => buildChartRows(activeSeries, excludeMaturing),
    [activeSeries, excludeMaturing],
  );
  const maturingCount = useMemo(
    () => activeSeries.points.filter((pt) => pt.maturing === true).length,
    [activeSeries],
  );

  const scopeColor =
    activeSeries.scope === "tiktok" ||
    activeSeries.scope === "youtube" ||
    activeSeries.scope === "instagram"
      ? PLATFORM_META[activeSeries.scope].color
      : "#0f766e";

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Robust Trends"
        subtitle="Trailing rolling median (window = 4) and Theil-Sen slope. Direction requires n ≥ 5 observations."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex items-center rounded-md p-0.5 text-xs"
              style={{
                backgroundColor: "var(--surface-subtle)",
                border: "1px solid var(--hairline)",
              }}
              role="group"
              aria-label="Trend granularity"
            >
              {GRANULARITIES.map((g) => {
                const active = granularity === g.value;
                return (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => onGranularityChange(g.value)}
                    className="relative rounded px-2.5 py-1 font-medium"
                    style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
                  >
                    {active && (
                      <motion.span
                        layoutId="trend-granularity-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline-strong)",
                        }}
                      />
                    )}
                    <span className="relative z-10">{g.label}</span>
                  </button>
                );
              })}
            </div>

            <select
              aria-label="Trend metric"
              value={metric}
              onChange={(e) => onMetricChange(e.target.value)}
              className="rounded-md px-3 py-1.5 text-xs font-medium outline-none"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline-strong)",
                color: "var(--ink)",
              }}
            >
              {metricOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <div className="editorial-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {["consolidated", ...data.by_platform.map((s) => s.scope)].map((scope) => {
              const active = activeSeries.scope === scope;
              return (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setSelectedScope(scope)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors"
                  style={{
                    backgroundColor: active ? "var(--ink)" : "var(--surface-subtle)",
                    color: active ? "var(--surface)" : "var(--ink-muted)",
                  }}
                >
                  {scope}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <TrendDirectionBadge
              direction={activeSeries.direction}
              sampleSize={activeSeries.sample_size_n}
            />
            <span className="font-mono-num" style={{ color: "var(--ink-muted)" }}>
              Slope:{" "}
              <strong style={{ color: "var(--ink)" }}>
                {activeSeries.slope !== null ? activeSeries.slope.toFixed(2) : "—"}
              </strong>
              /step
            </span>
          </div>
        </div>

        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartRows} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--hairline)" />
              <XAxis
                dataKey="label"
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                tickFormatter={(v: number) => formatMetricValue(metric, v)}
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                width={60}
              />
              <Tooltip
                formatter={(val: unknown, name: string) => {
                  const num = typeof val === "number" ? val : null;
                  const labelMap: Record<string, string> = {
                    value: "Observed",
                    rolling_median: "Rolling Median (w=4)",
                    theil_sen: "Theil-Sen Fit",
                  };
                  return [formatMetricValue(metric, num), labelMap[name] ?? name];
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--hairline-strong)"
                strokeWidth={1.25}
                dot={renderRawDot}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="rolling_median"
                stroke={scopeColor}
                strokeWidth={2.5}
                dot={false}
                connectNulls={false}
              />
              <Line
                type="linear"
                dataKey="theil_sen"
                stroke="var(--ink)"
                strokeWidth={1.75}
                strokeDasharray="6 4"
                dot={false}
                connectNulls={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div
          className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px]"
          style={{ borderColor: "var(--hairline)", color: "var(--ink-muted)" }}
        >
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: scopeColor }}
              />
              Rolling median (w={activeSeries.rolling_window})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-4 border-t-2 border-dashed"
                style={{ borderColor: "var(--ink)" }}
              />
              Theil-Sen slope
            </span>
            {maturingCount > 0 && (
              <span className="inline-flex items-center gap-1.5" style={{ color: "var(--amber)" }}>
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full border-2"
                  style={{ borderColor: "var(--amber)", backgroundColor: "var(--surface)" }}
                />
                Maturing (&lt;48h): {maturingCount} point(s)
              </span>
            )}
          </div>
          {excludeMaturing && maturingCount > 0 && (
            <span style={{ color: "var(--amber)" }}>
              Excluded from cumulative views Theil-Sen fit (rolling_median = null)
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {data.by_platform.map((series) => {
          const plat = series.scope as "tiktok" | "youtube" | "instagram";
          return (
            <div key={series.scope} className="editorial-card p-4">
              <div className="flex items-center justify-between gap-2">
                <PlatformBadge platform={plat} />
                <TrendDirectionBadge
                  direction={series.direction}
                  sampleSize={series.sample_size_n}
                />
              </div>
              <div
                className="font-mono-num mt-3 flex items-baseline justify-between text-xs"
                style={{ color: "var(--ink-muted)" }}
              >
                <span>Theil-Sen slope</span>
                <span className="text-sm font-semibold" style={{ color: "var(--ink)" }}>
                  {series.slope !== null ? `${series.slope > 0 ? "+" : ""}${series.slope.toFixed(2)}` : "—"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
