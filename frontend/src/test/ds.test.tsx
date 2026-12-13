import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BarChart3 } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import type { DatasetSummary, OverviewResponse } from "../api/types";
import { OverviewView } from "../components/OverviewView";
import {
  AppShell,
  Button,
  Card,
  ChartCard,
  ChartLegend,
  DataTable,
  DatasetSwitcher,
  EmptyState,
  ErrorState,
  FilterBar,
  KpiCard,
  LoadingSkeleton,
  PageHeader,
  PlatformBadge,
  Segmented,
  Sidebar,
  StatDelta,
  StatusBadge,
  Topbar,
} from "../ds";

const SAMPLE_DATASETS: DatasetSummary[] = [
  {
    dataset_id: "demo",
    name: "Synthetic Demo Dataset",
    created_at: "2026-05-25T18:00:00Z",
    pages_row_count: 36,
    videos_row_count: 58,
    unique_videos: 58,
    raw_observations: 58,
    platforms: ["tiktok", "youtube", "instagram"],
    is_demo: true,
  },
  {
    dataset_id: "ds_custom",
    name: "Custom Export",
    created_at: "2026-12-03T18:00:00Z",
    pages_row_count: 0,
    videos_row_count: 12,
    unique_videos: 12,
    raw_observations: 20,
    snapshot_dates: ["2026-12-03", "2026-12-10"],
    platforms: ["tiktok", "youtube"],
    is_demo: false,
  },
];

describe("design system primitives (src/ds/)", () => {
  it("renders Button variants and triggers click", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <div>
        <Button variant="primary" onClick={onClick}>
          Primary
        </Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
      </div>,
    );
    await user.click(screen.getByRole("button", { name: "Primary" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Secondary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ghost" })).toBeInTheDocument();
  });

  it("renders Card compound sections, PageHeader, ChartCard and ChartLegend", () => {
    render(
      <div>
        <PageHeader title="Analytics Title" subtitle="Subtitle text" />
        <Card interactive>
          <Card.Header>Header Slot</Card.Header>
          <Card.Body>Body Slot</Card.Body>
          <Card.Footer>Footer Slot</Card.Footer>
        </Card>
        <ChartCard
          title="Views Chart"
          legend={
            <ChartLegend
              items={[
                { id: "tt", label: "TikTok", color: "var(--p-tiktok)", dashArray: "0" },
                { id: "yt", label: "YouTube Shorts", color: "var(--p-youtube)", dashArray: "6 3" },
              ]}
            />
          }
        >
          <div>Chart Body</div>
        </ChartCard>
      </div>,
    );
    expect(screen.getByRole("heading", { name: "Analytics Title" })).toBeInTheDocument();
    expect(screen.getByText("Header Slot")).toBeInTheDocument();
    expect(screen.getByText("Footer Slot")).toBeInTheDocument();
    expect(screen.getByText("Views Chart")).toBeInTheDocument();
    expect(screen.getByText("TikTok")).toBeInTheDocument();
  });

  it("renders PlatformBadge and all StatusBadge variants with explicit text", () => {
    render(
      <div>
        <PlatformBadge platform="tiktok" />
        <PlatformBadge platform="youtube" compact />
        <PlatformBadge platform="instagram" />
        <StatusBadge variant="maturing" />
        <StatusBadge variant="insufficient" />
        <StatusBadge variant="ok" />
        <StatusBadge variant="warn" />
        <StatusBadge variant="err" />
        <StatusBadge variant="demo" />
        <StatusBadge variant="human-confirm" />
      </div>,
    );
    expect(screen.getByText("TikTok")).toBeInTheDocument();
    expect(screen.getByText("YT")).toBeInTheDocument();
    expect(screen.getByText("Instagram")).toBeInTheDocument();
    expect(screen.getByText("Maturing (<48h)")).toBeInTheDocument();
    expect(screen.getByText("Insufficient data (n < 5)")).toBeInTheDocument();
    expect(
      screen.getByText("Requires human confirmation — never auto-merged"),
    ).toBeInTheDocument();
  });

  it("enforces StatDelta explicit label 'vs. mediana geral (n = X)' and hides delta on null or <2 platforms", () => {
    const { rerender } = render(
      <KpiCard
        label="Median video views"
        value="5.00K"
        delta={
          <StatDelta
            baseline={5000}
            entries={[
              { platform: "tiktok", value: 6550 },
              { platform: "youtube", value: 5250 },
              { platform: "instagram", value: 3000 },
            ]}
          />
        }
      />,
    );

    expect(screen.getByText("vs. mediana geral (n = 3)")).toBeInTheDocument();
    expect(screen.getByText(/\+31%/)).toBeInTheDocument();
    expect(screen.getByText(/−40%/)).toBeInTheDocument();

    // Null baseline -> renders "—" without arrow and without variation label
    rerender(
      <KpiCard
        label="Median shares / 1k"
        value="—"
        delta={
          <StatDelta
            baseline={null}
            entries={[
              { platform: "tiktok", value: 12 },
              { platform: "youtube", value: 8 },
            ]}
          />
        }
      />,
    );
    expect(screen.queryByText(/vs\. mediana geral/)).not.toBeInTheDocument();
    expect(screen.queryByText(/[▲▼]/)).not.toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);

    // Fewer than 2 platforms -> renders "—" without arrow and without variation label
    rerender(
      <KpiCard
        label="Median video views"
        value="6.55K"
        delta={
          <StatDelta baseline={6550} entries={[{ platform: "tiktok", value: 6550 }]} />
        }
      />,
    );
    expect(screen.queryByText(/vs\. mediana geral/)).not.toBeInTheDocument();
    expect(screen.queryByText(/[▲▼]/)).not.toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders DataTable, EmptyState, ErrorState, and LoadingSkeleton", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    const onRetry = vi.fn();

    render(
      <div>
        <DataTable
          columns={[
            { key: "name", header: "Name", render: (r: { id: string; val: number }) => r.id },
            {
              key: "val",
              header: "Value",
              align: "right",
              render: (r: { id: string; val: number }) => r.val,
            },
          ]}
          rows={[{ id: "row-1", val: 42 }]}
          rowKey={(r) => r.id}
        />
        <EmptyState
          title="No data"
          description="Try clearing filters."
          actionLabel="Limpar filtros"
          onAction={onClear}
        />
        <ErrorState message="Backend offline" onRetry={onRetry} />
        <LoadingSkeleton variant="overview" />
      </div>,
    );

    expect(screen.getByText("row-1")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(onClear).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    expect(screen.getByLabelText("Loading overview")).toHaveAttribute("aria-busy", "true");
  });

  it("renders Segmented, DatasetSwitcher (hides delete for demo), Sidebar, Topbar, FilterBar", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const onSelectDs = vi.fn();
    const onDelete = vi.fn();
    const onReset = vi.fn();

    const { rerender } = render(
      <div>
        <Segmented selected={["tiktok", "youtube"]} onToggle={onToggle} />
        <DatasetSwitcher
          datasets={SAMPLE_DATASETS}
          value="demo"
          onChange={onSelectDs}
          onRequestDelete={onDelete}
        />
        <Sidebar
          items={[{ id: "overview", label: "Overview", icon: BarChart3 }]}
          activeId="overview"
          onSelect={vi.fn()}
          datasets={SAMPLE_DATASETS}
          datasetId="demo"
          onDatasetChange={onSelectDs}
          theme="light"
          onToggleTheme={vi.fn()}
        />
        <Topbar
          title="Overview"
          contextChip="58 vídeos · 58 snapshots"
          onOpenImport={vi.fn()}
          onOpenMenu={vi.fn()}
        />
        <FilterBar
          platforms={["tiktok"]}
          onTogglePlatform={onToggle}
          dateFrom="2026-05-01"
          dateTo=""
          onDateFromChange={vi.fn()}
          onDateToChange={vi.fn()}
          dirty
          onReset={onReset}
        />
      </div>,
    );

    expect(screen.queryByLabelText("Delete selected dataset")).not.toBeInTheDocument();
    expect(screen.getAllByText("DEMO").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("58 vídeos · 58 snapshots")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(onReset).toHaveBeenCalledTimes(1);

    rerender(
      <DatasetSwitcher
        datasets={SAMPLE_DATASETS}
        value="ds_custom"
        onChange={onSelectDs}
        onRequestDelete={onDelete}
      />,
    );
    await user.click(screen.getByLabelText("Delete selected dataset"));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("opens mobile drawer in AppShell and closes it on Escape key", async () => {
    const user = userEvent.setup();
    render(
      <AppShell
        navItems={[{ id: "overview", label: "Overview", icon: BarChart3 }]}
        activeView="overview"
        onSelectView={vi.fn()}
        pageTitle="Overview"
        datasets={SAMPLE_DATASETS}
        datasetId="demo"
        onDatasetChange={vi.fn()}
        onOpenImport={vi.fn()}
        theme="light"
        onToggleTheme={vi.fn()}
        platforms={["tiktok", "youtube", "instagram"]}
        onTogglePlatform={vi.fn()}
        dateFrom=""
        dateTo=""
        onDateFromChange={vi.fn()}
        onDateToChange={vi.fn()}
        filtersDirty={false}
        onResetFilters={vi.fn()}
      >
        <div>Main content</div>
      </AppShell>,
    );

    expect(screen.getByRole("link", { name: "Pular para o conteúdo" })).toHaveAttribute(
      "href",
      "#conteudo",
    );

    await user.click(screen.getByLabelText("Open navigation menu"));
    expect(screen.getByRole("dialog", { name: "Navigation drawer" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Navigation drawer" })).not.toBeInTheDocument();
  });
});

describe("OverviewView v0.2.2 behavior & guardrails", () => {
  it("renders EmptyState with Limpar filtros action when total_videos is 0", async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    const emptyOverview: OverviewResponse = {
      dataset_id: "demo",
      filters: { platforms: ["tiktok"], date_from: "2099-01-01", date_to: null },
      total_videos: 0,
      mature_videos: 0,
      maturing_videos: 0,
      total_video_views: 0,
      median_video_views: null,
      median_core_engagement_rate: null,
      median_shares_per_1k: null,
      median_followers_per_1k: null,
      total_page_snapshots: 0,
      platforms: [],
      null_rates: {},
    };

    render(<OverviewView data={emptyOverview} onResetFilters={onReset} />);
    expect(screen.getByText(/Nenhum vídeo encontrado/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("renders platform deltas with explicit 'vs. mediana geral (n = 3)' label and omits delta on Total views", () => {
    const multiPlatformOverview: OverviewResponse = {
      dataset_id: "demo",
      filters: { platforms: null, date_from: null, date_to: null },
      total_videos: 30,
      mature_videos: 28,
      maturing_videos: 2,
      total_video_views: 150000,
      median_video_views: 5000,
      median_core_engagement_rate: 7.0,
      median_shares_per_1k: 10.0,
      median_followers_per_1k: null,
      total_page_snapshots: 6,
      platforms: [
        {
          platform: "tiktok",
          videos_count: 10,
          mature_videos_count: 9,
          maturing_videos_count: 1,
          total_video_views: 65000,
          median_video_views: 6550,
          median_core_engagement_rate: 8.4,
          median_shares_per_1k: 12.0,
          median_followers_per_1k: null,
          pages_snapshots_count: 2,
          latest_followers_total: 10000,
          total_page_views: 70000,
        },
        {
          platform: "youtube",
          videos_count: 10,
          mature_videos_count: 10,
          maturing_videos_count: 0,
          total_video_views: 55000,
          median_video_views: 5250,
          median_core_engagement_rate: 7.0,
          median_shares_per_1k: 9.0,
          median_followers_per_1k: null,
          pages_snapshots_count: 2,
          latest_followers_total: 8000,
          total_page_views: 60000,
        },
        {
          platform: "instagram",
          videos_count: 10,
          mature_videos_count: 9,
          maturing_videos_count: 1,
          total_video_views: 30000,
          median_video_views: 3000,
          median_core_engagement_rate: 5.6,
          median_shares_per_1k: 8.0,
          median_followers_per_1k: null,
          pages_snapshots_count: 2,
          latest_followers_total: 6000,
          total_page_views: 32000,
        },
      ],
      null_rates: {
        videos: { retention_3s_pct: 0.33, saves: 0.5 },
        pages: { impressions: 0.67 },
      },
    };

    render(<OverviewView data={multiPlatformOverview} />);
    expect(screen.getAllByText("vs. mediana geral (n = 3)").length).toBe(3);
    expect(screen.getByText(/\+31%/)).toBeInTheDocument();
    expect(screen.getByText(/−40%/)).toBeInTheDocument();
    expect(screen.getByText("Transparência de nulos")).toBeInTheDocument();
    expect(screen.getByText("Median views por plataforma")).toBeInTheDocument();
  });
});
