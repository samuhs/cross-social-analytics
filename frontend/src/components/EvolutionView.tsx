import { useMemo, useState, type ReactElement } from "react";
import { Activity, Clock } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type {
  Platform,
  SnapshotEvolutionItem,
  SnapshotEvolutionResponse,
  SnapshotHistoryPoint,
} from "../api/types";
import {
  formatCompact,
  formatDateShort,
  formatInt,
  formatSignedInt,
  NULL_DISPLAY,
  PLATFORM_META,
} from "../lib/format";
import { SectionHeader } from "./MotionPrimitives";
import { PlatformBadge } from "./PlatformBadge";

interface EvolutionViewProps {
  data: SnapshotEvolutionResponse;
  platforms?: Platform[];
}

interface HistoryChartDatum {
  dateLabel: string;
  collected_at: string;
  views: number;
  likes: number;
  age_days: number;
  maturing: boolean;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const low = sorted[mid - 1];
  const high = sorted[mid];
  if (low === undefined || high === undefined) {
    return null;
  }
  return (low + high) / 2;
}

function MiniHistorySparkline({
  history,
  color,
}: {
  history: SnapshotHistoryPoint[];
  color: string;
}) {
  if (history.length < 2) {
    return <span style={{ color: "var(--ink-faint)" }}>{NULL_DISPLAY}</span>;
  }

  const width = 92;
  const height = 28;
  const pad = 5;
  const viewsList = history.map((pt) => pt.views);
  const minV = Math.min(...viewsList);
  const maxV = Math.max(...viewsList);
  const span = maxV - minV || 1;

  const coords = history.map((pt, idx) => {
    const x = pad + (idx / (history.length - 1)) * (width - pad * 2);
    const y = height - pad - ((pt.views - minV) / span) * (height - pad * 2);
    return { x, y, maturing: pt.maturing };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-label="Views evolution sparkline"
      className="inline-block align-middle"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polylinePoints}
      />
      {coords.map((c, idx) =>
        c.maturing ? (
          <circle
            key={`spark-mat-${idx}`}
            cx={c.x}
            cy={c.y}
            r={3.2}
            fill="var(--surface)"
            stroke="var(--amber)"
            strokeWidth={1.75}
          />
        ) : (
          <circle
            key={`spark-pt-${idx}`}
            cx={c.x}
            cy={c.y}
            r={2.4}
            fill={color}
          />
        ),
      )}
    </svg>
  );
}

function renderEvolutionDot(
  color: string,
): (props: {
  cx?: number;
  cy?: number;
  payload?: HistoryChartDatum;
  index?: number;
}) => ReactElement<SVGElement> {
  return function EvolutionDot(props) {
    const { cx, cy, payload, index } = props;
    if (cx === undefined || cy === undefined || !payload) {
      return <g key={`evo-empty-${index ?? 0}`} />;
    }
    if (payload.maturing) {
      return (
        <circle
          key={`evo-maturing-${index ?? 0}`}
          cx={cx}
          cy={cy}
          r={5.5}
          fill="var(--surface)"
          stroke="var(--amber)"
          strokeWidth={2.25}
        />
      );
    }
    return (
      <circle
        key={`evo-mature-${index ?? 0}`}
        cx={cx}
        cy={cy}
        r={4}
        fill={color}
        stroke="var(--surface)"
        strokeWidth={1.5}
      />
    );
  };
}

function deltaColor(delta: number): string {
  if (delta > 0) {
    return "var(--emerald)";
  }
  if (delta < 0) {
    return "var(--crimson)";
  }
  return "var(--ink-muted)";
}

export function EvolutionView({ data, platforms }: EvolutionViewProps) {
  const visibleItems = useMemo(() => {
    if (!platforms || platforms.length === 0 || platforms.length === 3) {
      return data.items;
    }
    return data.items.filter((item) => platforms.includes(item.platform));
  }, [data.items, platforms]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const selectedItem: SnapshotEvolutionItem | null = useMemo(() => {
    if (visibleItems.length === 0) {
      return null;
    }
    if (selectedKey) {
      const found = visibleItems.find(
        (item) => `${item.platform}:${item.video_id}` === selectedKey,
      );
      if (found) {
        return found;
      }
    }
    return visibleItems[0] ?? null;
  }, [visibleItems, selectedKey]);

  const medianDelta = useMemo(
    () => computeMedian(visibleItems.map((i) => i.delta_views)),
    [visibleItems],
  );
  const maxSnapshots = useMemo(
    () => (visibleItems.length > 0 ? Math.max(...visibleItems.map((i) => i.snapshot_count)) : 0),
    [visibleItems],
  );

  const chartData: HistoryChartDatum[] = useMemo(() => {
    if (!selectedItem) {
      return [];
    }
    return selectedItem.history.map((pt) => ({
      dateLabel: formatDateShort(pt.collected_at),
      collected_at: pt.collected_at,
      views: pt.views,
      likes: pt.likes,
      age_days: pt.age_days,
      maturing: pt.maturing,
    }));
  }, [selectedItem]);

  if (data.total_tracked_videos === 0) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Snapshot Evolution"
          subtitle="Longitudinal view growth across repeated collections. Views are never summed across snapshots."
        />
        <div className="editorial-card p-8 text-center">
          <Activity
            className="mx-auto h-7 w-7"
            style={{ color: "var(--accent)" }}
          />
          <h3 className="mt-3 text-sm font-semibold" style={{ color: "var(--ink)" }}>
            No multi-snapshot evolution tracked yet
          </h3>
          <p
            className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed"
            style={{ color: "var(--ink-muted)" }}
          >
            Snapshot evolution requires at least 2 snapshots of the same video collected on
            different dates. Import a newer export into this dataset to compare cumulative views
            over time without ever summing snapshots together.
          </p>
        </div>
      </div>
    );
  }

  const selectedMeta = selectedItem ? PLATFORM_META[selectedItem.platform] : null;
  const selectedHasMaturing = selectedItem?.history.some((pt) => pt.maturing) ?? false;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Snapshot Evolution"
        subtitle="Track longitudinal view growth for videos observed across 2 or more collection snapshots. Views are cumulative per snapshot and never summed across snapshots."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="editorial-card p-4 tabular-nums">
          <p className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
            Tracked videos (≥2 snapshots)
          </p>
          <p className="font-mono-num mt-1 text-2xl font-semibold" style={{ color: "var(--ink)" }}>
            {formatInt(visibleItems.length)}
          </p>
        </div>
        <div className="editorial-card p-4 tabular-nums">
          <p className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
            Median view delta (prev → latest)
          </p>
          <p
            className="font-mono-num mt-1 text-2xl font-semibold"
            style={{ color: medianDelta !== null ? deltaColor(medianDelta) : "var(--ink-muted)" }}
          >
            {formatSignedInt(medianDelta)}
          </p>
        </div>
        <div className="editorial-card p-4 tabular-nums">
          <p className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
            Max snapshot depth
          </p>
          <p className="font-mono-num mt-1 text-2xl font-semibold" style={{ color: "var(--ink)" }}>
            {maxSnapshots} snapshots
          </p>
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="editorial-card p-6 text-center text-xs" style={{ color: "var(--ink-muted)" }}>
          No tracked multi-snapshot videos match the currently selected platform filter.
        </div>
      ) : (
        <>
          {selectedItem && selectedMeta && (
            <section className="editorial-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PlatformBadge platform={selectedItem.platform} compact />
                    <span
                      className="font-mono-num rounded px-2 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: "var(--surface-subtle)",
                        border: "1px solid var(--hairline)",
                        color: "var(--ink-muted)",
                      }}
                    >
                      {selectedItem.content_id ?? NULL_DISPLAY}
                    </span>
                    <span className="font-mono-num text-[11px]" style={{ color: "var(--ink-faint)" }}>
                      {selectedItem.video_id}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold" style={{ color: "var(--ink)" }}>
                    {selectedItem.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                  <div>
                    <span className="block text-[11px]" style={{ color: "var(--ink-faint)" }}>
                      Prev → Latest
                    </span>
                    <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
                      {formatInt(selectedItem.prev_views)} → {formatInt(selectedItem.latest_views)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px]" style={{ color: "var(--ink-faint)" }}>
                      Delta ({selectedItem.delta_days.toFixed(1)}d)
                    </span>
                    <span
                      className="font-mono-num font-semibold"
                      style={{ color: deltaColor(selectedItem.delta_views) }}
                    >
                      {formatSignedInt(selectedItem.delta_views)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 12, right: 16, bottom: 4, left: 4 }}>
                    <CartesianGrid
                      stroke="var(--hairline)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
                      axisLine={{ stroke: "var(--hairline)" }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v: number) => formatCompact(v)}
                      tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [
                        typeof val === "number" ? formatInt(val) : NULL_DISPLAY,
                        "Cumulative Views",
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="views"
                      stroke={selectedMeta.color}
                      strokeWidth={2}
                      dot={renderEvolutionDot(selectedMeta.color)}
                      activeDot={{ r: 5.5, fill: selectedMeta.color }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px]"
                style={{ borderColor: "var(--hairline)", color: "var(--ink-muted)" }}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: selectedMeta.color }}
                    />
                    Mature snapshot (≥48h)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: "2px solid var(--amber)",
                      }}
                    />
                    Maturing snapshot (&lt;48h)
                  </span>
                </div>
                {selectedHasMaturing && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      color: "var(--amber)",
                    }}
                  >
                    <Clock className="h-3 w-3" />
                    Includes maturing observation
                  </span>
                )}
              </div>
            </section>
          )}

          <section className="editorial-card overflow-hidden">
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
              style={{ borderColor: "var(--hairline)" }}
            >
              <h3 className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                Tracked Videos ({visibleItems.length})
              </h3>
              <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
                Click a row to inspect its snapshot curve
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr
                    className="border-b text-[11px]"
                    style={{
                      borderColor: "var(--hairline)",
                      backgroundColor: "var(--surface-subtle)",
                      color: "var(--ink-muted)",
                    }}
                  >
                    <th className="whitespace-nowrap px-4 py-2.5 font-medium">Platform</th>
                    <th className="px-4 py-2.5 font-medium">Video</th>
                    <th className="whitespace-nowrap px-4 py-2.5 font-medium">Content ID</th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">
                      Snapshots
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">
                      Prev → Latest Views
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">
                      Delta Views
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">
                      Delta Days
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-right font-medium">
                      History
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const rowKey = `${item.platform}:${item.video_id}`;
                    const isSelected =
                      selectedItem !== null &&
                      `${selectedItem.platform}:${selectedItem.video_id}` === rowKey;
                    const meta = PLATFORM_META[item.platform];
                    return (
                      <tr
                        key={rowKey}
                        onClick={() => setSelectedKey(rowKey)}
                        className="cursor-pointer border-b transition-colors last:border-b-0"
                        style={{
                          borderColor: "var(--hairline)",
                          backgroundColor: isSelected ? "var(--accent-soft)" : "transparent",
                        }}
                      >
                        <td className="whitespace-nowrap px-4 py-3">
                          <PlatformBadge platform={item.platform} compact />
                        </td>
                        <td className="max-w-[260px] px-4 py-3">
                          <p className="truncate font-medium" style={{ color: "var(--ink)" }}>
                            {item.title}
                          </p>
                          <p
                            className="font-mono-num truncate text-[11px]"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {item.video_id}
                          </p>
                        </td>
                        <td
                          className="font-mono-num whitespace-nowrap px-4 py-3"
                          style={{
                            color: item.content_id ? "var(--accent)" : "var(--ink-faint)",
                          }}
                        >
                          {item.content_id ?? NULL_DISPLAY}
                        </td>
                        <td
                          className="font-mono-num whitespace-nowrap px-4 py-3 text-right"
                          style={{ color: "var(--ink)" }}
                        >
                          {item.snapshot_count}
                        </td>
                        <td
                          className="font-mono-num whitespace-nowrap px-4 py-3 text-right"
                          style={{ color: "var(--ink)" }}
                        >
                          {formatInt(item.prev_views)} → {formatInt(item.latest_views)}
                        </td>
                        <td
                          className="font-mono-num whitespace-nowrap px-4 py-3 text-right font-semibold"
                          style={{ color: deltaColor(item.delta_views) }}
                        >
                          {formatSignedInt(item.delta_views)}
                        </td>
                        <td
                          className="font-mono-num whitespace-nowrap px-4 py-3 text-right"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {item.delta_days.toFixed(1)}d
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <MiniHistorySparkline history={item.history} color={meta.color} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
