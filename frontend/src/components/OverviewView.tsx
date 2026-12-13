import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { OverviewResponse, Platform, PlatformOverview } from "../api/types";
import {
  Card,
  ChartCard,
  ChartLegend,
  DataTable,
  DS_PLATFORMS,
  EmptyState,
  KpiCard,
  PageHeader,
  PlatformBadge,
  StatDelta,
  StatusBadge,
  type DataTableColumn,
} from "../ds";
import {
  formatCompact,
  formatInt,
  formatPer1k,
  formatPercent,
  NULL_DISPLAY,
} from "../lib/format";

interface OverviewViewProps {
  data: OverviewResponse;
  onResetFilters?: () => void;
}

interface BarDatum {
  platform: Platform;
  label: string;
  medianViews: number;
  formatted: string;
  color: string;
}

function MedianBarTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: BarDatum }[];
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const item = payload[0].payload;
  return (
    <div
      className="rounded-[var(--r-sm)] px-3 py-2 text-[13px] leading-[18px] tabular-nums"
      style={{
        backgroundColor: "var(--surface)",
        border: "1px solid var(--line-strong)",
        boxShadow: "var(--shadow-pop)",
        color: "var(--ink)",
      }}
    >
      <div className="flex items-center gap-2 font-medium">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: item.color }}
          aria-hidden="true"
        />
        <span>{item.label}</span>
      </div>
      <p className="font-mono-num mt-1 font-semibold">
        {formatInt(item.medianViews)} views (mediana madura)
      </p>
    </div>
  );
}

function NullTransparencyList({
  title,
  entries,
  emptyMessage,
}: {
  title: string;
  entries: [string, number][];
  emptyMessage: string;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="ds-label" style={{ color: "var(--ink)" }}>
          {title}
        </h4>
        <span className="font-mono-num text-[13px]" style={{ color: "var(--muted)" }}>
          {entries.length} {entries.length === 1 ? "coluna" : "colunas"}
        </span>
      </div>

      {entries.length === 0 ? (
        <p className="text-[13px] leading-[18px]" style={{ color: "var(--muted)" }}>
          {emptyMessage}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {entries.map(([col, rate]) => {
            const pct = Math.min(100, Math.max(0, Math.round(rate * 100)));
            return (
              <li key={col} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[13px] leading-[18px]">
                  <span className="font-mono-num truncate" style={{ color: "var(--ink)" }}>
                    {col}:
                  </span>
                  <span className="font-mono-num shrink-0 font-medium" style={{ color: "var(--muted)" }}>
                    {pct}%
                  </span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: "var(--surface-2)" }}
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: pct >= 50 ? "var(--warn)" : "var(--accent)",
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function OverviewView({ data, onResetFilters }: OverviewViewProps) {
  if (data.total_videos === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Overview"
          subtitle="Normalized cross-platform summary. Structural nulls display as — and mature medians exclude videos under 48 hours."
        />
        <EmptyState
          title="Nenhum vídeo encontrado para os filtros ativos"
          description="Ajuste as plataformas selecionadas ou o intervalo de datas para visualizar as métricas consolidadas."
          actionLabel={onResetFilters ? "Limpar filtros" : undefined}
          onAction={onResetFilters}
        />
      </div>
    );
  }

  const videoNullEntries = Object.entries(data.null_rates.videos ?? {})
    .filter(([, rate]) => rate > 0)
    .sort((a, b) => b[1] - a[1]);

  const pageNullEntries = Object.entries(data.null_rates.pages ?? {})
    .filter(([, rate]) => rate > 0)
    .sort((a, b) => b[1] - a[1]);

  const viewsEntries = data.platforms.map((p) => ({
    platform: p.platform,
    value: p.median_video_views,
  }));
  const engEntries = data.platforms.map((p) => ({
    platform: p.platform,
    value: p.median_core_engagement_rate,
  }));
  const sharesEntries = data.platforms.map((p) => ({
    platform: p.platform,
    value: p.median_shares_per_1k,
  }));
  const followersEntries = data.platforms.map((p) => ({
    platform: p.platform,
    value: p.median_followers_per_1k,
  }));

  // Strictly omit platforms with null median_video_views so null NEVER renders as a 0 bar
  const barData: BarDatum[] = data.platforms
    .filter((p) => p.median_video_views !== null && Number.isFinite(p.median_video_views))
    .map((p) => ({
      platform: p.platform,
      label: DS_PLATFORMS[p.platform].label,
      medianViews: p.median_video_views as number,
      formatted: formatCompact(p.median_video_views),
      color: DS_PLATFORMS[p.platform].cssVar,
    }));

  const nullMedianPlatforms = data.platforms
    .filter((p) => p.median_video_views === null)
    .map((p) => DS_PLATFORMS[p.platform].label);

  const tableColumns: DataTableColumn<PlatformOverview>[] = [
    {
      key: "platform",
      header: "Plataforma",
      render: (row) => (
        <div className="flex items-center gap-2">
          <PlatformBadge platform={row.platform} />
          {row.maturing_videos_count > 0 && (
            <StatusBadge variant="maturing" label={`Maturing (<48h): ${row.maturing_videos_count}`} />
          )}
        </div>
      ),
    },
    {
      key: "mature_count",
      header: "Maduros",
      align: "right",
      render: (row) => formatInt(row.mature_videos_count),
    },
    {
      key: "median_views",
      header: "Mediana views",
      align: "right",
      render: (row) => (
        <span className="font-semibold">{formatCompact(row.median_video_views)}</span>
      ),
    },
    {
      key: "total_views",
      header: "Total views",
      align: "right",
      render: (row) => formatCompact(row.total_video_views),
    },
    {
      key: "engagement",
      header: "Engajamento",
      align: "right",
      render: (row) => formatPercent(row.median_core_engagement_rate, 2),
    },
    {
      key: "shares",
      header: "Shares / 1k",
      align: "right",
      render: (row) => formatPer1k(row.median_shares_per_1k, 2),
    },
    {
      key: "followers_1k",
      header: "Seguidores / 1k",
      align: "right",
      render: (row) => formatPer1k(row.median_followers_per_1k, 2),
    },
    {
      key: "followers_total",
      header: "Seguidores atuais",
      align: "right",
      render: (row) => formatCompact(row.latest_followers_total),
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        subtitle="Normalized cross-platform summary. Structural nulls display as — and mature medians exclude videos under 48 hours."
      />

      {/* 6 KPI Cards: 6 -> 3 -> 2 -> 1 columns */}
      <section aria-label="Key metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard
            label="Total video views"
            value={formatCompact(data.total_video_views)}
            sublabel={`n = ${formatInt(data.total_videos)} vídeos (último snapshot)`}
          />
          <KpiCard
            label="Median video views"
            value={formatCompact(data.median_video_views)}
            sublabel="Mature videos median (≥48h)"
            delta={<StatDelta baseline={data.median_video_views} entries={viewsEntries} />}
          />
          <KpiCard
            label="Median engagement"
            value={formatPercent(data.median_core_engagement_rate, 2)}
            sublabel={`n = ${formatInt(data.total_videos)} · core eng. rate`}
            delta={
              <StatDelta baseline={data.median_core_engagement_rate} entries={engEntries} />
            }
          />
          <KpiCard
            label="Median shares / 1k"
            value={formatPer1k(data.median_shares_per_1k, 2)}
            sublabel="Videos with views ≥ 100"
            delta={<StatDelta baseline={data.median_shares_per_1k} entries={sharesEntries} />}
          />
          <KpiCard
            label="Median followers / 1k"
            value={formatPer1k(data.median_followers_per_1k, 2)}
            sublabel="Views ≥ 100 & non-null gains"
            delta={
              <StatDelta baseline={data.median_followers_per_1k} entries={followersEntries} />
            }
          />
          <KpiCard
            label="Mature / Maturing"
            value={`${formatInt(data.mature_videos)} / ${formatInt(data.maturing_videos)}`}
            sublabel={`${formatInt(data.total_page_snapshots)} page snapshots`}
            delta={
              data.maturing_videos > 0 ? (
                <div className="mt-3 border-t pt-2.5" style={{ borderColor: "var(--line)" }}>
                  <StatusBadge variant="maturing" />
                </div>
              ) : undefined
            }
          />
        </div>
      </section>

      {/* Platform breakdown table (desktop) / cards (mobile) + Horizontal Bar Chart */}
      <section aria-label="Platform breakdown" className="space-y-4">
        <Card>
          <Card.Header>
            <div>
              <h3 className="ds-h2" style={{ color: "var(--ink)" }}>
                Comparativo por plataforma
              </h3>
              <p className="mt-0.5 text-[13px] leading-[18px]" style={{ color: "var(--muted)" }}>
                Medianas maduras (≥48h) alinhadas diretamente com a normalização Cross-Platform.
              </p>
            </div>
          </Card.Header>

          {/* Desktop dense comparative table */}
          <div className="hidden md:block">
            <DataTable
              columns={tableColumns}
              rows={data.platforms}
              rowKey={(row) => row.platform}
              caption="Platform metrics comparison"
            />
          </div>

          {/* Mobile stacked cards (<768px) */}
          <div className="divide-y md:hidden" style={{ borderColor: "var(--line)" }}>
            {data.platforms.map((plat) => (
              <div key={plat.platform} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <PlatformBadge platform={plat.platform} />
                  <div className="flex items-center gap-2 text-[13px] tabular-nums">
                    <span style={{ color: "var(--muted)" }}>
                      {formatInt(plat.mature_videos_count)} maduros
                    </span>
                    {plat.maturing_videos_count > 0 && <StatusBadge variant="maturing" />}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
                  <div>
                    <dt style={{ color: "var(--muted)" }}>Mediana views</dt>
                    <dd className="font-mono-num mt-0.5 font-semibold" style={{ color: "var(--ink)" }}>
                      {formatCompact(plat.median_video_views)}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: "var(--muted)" }}>Total views</dt>
                    <dd className="font-mono-num mt-0.5 font-semibold" style={{ color: "var(--ink)" }}>
                      {formatCompact(plat.total_video_views)}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: "var(--muted)" }}>Engajamento</dt>
                    <dd className="font-mono-num mt-0.5" style={{ color: "var(--ink)" }}>
                      {formatPercent(plat.median_core_engagement_rate, 2)}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: "var(--muted)" }}>Shares / 1k</dt>
                    <dd className="font-mono-num mt-0.5" style={{ color: "var(--ink)" }}>
                      {formatPer1k(plat.median_shares_per_1k, 2)}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: "var(--muted)" }}>Seguidores / 1k</dt>
                    <dd className="font-mono-num mt-0.5" style={{ color: "var(--ink)" }}>
                      {formatPer1k(plat.median_followers_per_1k, 2)}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: "var(--muted)" }}>Seguidores atuais</dt>
                    <dd className="font-mono-num mt-0.5" style={{ color: "var(--ink)" }}>
                      {formatCompact(plat.latest_followers_total)}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </Card>

        <ChartCard
          title="Median views por plataforma"
          subtitle="Mediana de visualizações de vídeos maduros (≥48h); valores nulos nunca viram barra zero."
          legend={
            <ChartLegend
              items={barData.map((item) => ({
                id: item.platform,
                label: item.label,
                color: item.color,
              }))}
            />
          }
          footer={
            nullMedianPlatforms.length > 0 ? (
              <span className="text-[13px]" style={{ color: "var(--muted)" }}>
                Sem mediana madura disponível ({NULL_DISPLAY}): {nullMedianPlatforms.join(", ")}
              </span>
            ) : undefined
          }
        >
          {barData.length === 0 ? (
            <p className="py-6 text-center text-[13px]" style={{ color: "var(--muted)" }}>
              Sem plataformas com mediana madura disponível ({NULL_DISPLAY}).
            </p>
          ) : (
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barData}
                  layout="vertical"
                  margin={{ top: 4, right: 56, bottom: 4, left: 8 }}
                >
                  <CartesianGrid
                    stroke="var(--line)"
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    tickFormatter={(v: number) => formatCompact(v)}
                    tick={{ fontSize: 13, fill: "var(--muted)", fontFamily: "var(--font-mono)" }}
                    axisLine={{ stroke: "var(--line)" }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={116}
                    tick={{ fontSize: 13, fill: "var(--ink)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--surface-2)", opacity: 0.6 }}
                    content={<MedianBarTooltip />}
                  />
                  <Bar dataKey="medianViews" radius={[0, 6, 6, 0]} barSize={24} isAnimationActive={false}>
                    {barData.map((entry) => (
                      <Cell key={entry.platform} fill={entry.color} />
                    ))}
                    <LabelList
                      dataKey="formatted"
                      position="right"
                      style={{
                        fill: "var(--ink)",
                        fontSize: 13,
                        fontFamily: "var(--font-mono)",
                        fontWeight: 500,
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </section>

      {/* Structural null transparency */}
      <section aria-label="Null transparency">
        <Card>
          <Card.Header>
            <div>
              <h3 className="ds-h2" style={{ color: "var(--ink)" }}>
                Transparência de nulos
              </h3>
              <p className="mt-0.5 text-[13px] leading-[18px]" style={{ color: "var(--muted)" }}>
                Colunas ausentes por plataforma permanecem estritamente como nulo ({NULL_DISPLAY}),
                nunca convertidas em zero.
              </p>
            </div>
            <span className="font-mono-num text-[13px]" style={{ color: "var(--muted)" }}>
              {videoNullEntries.length} cols vídeos · {pageNullEntries.length} cols páginas
            </span>
          </Card.Header>
          <Card.Body>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <NullTransparencyList
                title="Vídeos"
                entries={videoNullEntries}
                emptyMessage="Nenhum valor nulo nas linhas de vídeo filtradas."
              />
              <NullTransparencyList
                title="Páginas"
                entries={pageNullEntries}
                emptyMessage="Nenhum valor nulo nos snapshots de página filtrados."
              />
            </div>
          </Card.Body>
        </Card>
      </section>
    </div>
  );
}
