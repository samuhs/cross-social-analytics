import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CrossPlatformView } from "../components/CrossPlatformView";
import { InsightsMatcherView } from "../components/InsightsMatcherView";
import { OutliersView } from "../components/OutliersView";
import { OverviewView } from "../components/OverviewView";
import { TrendDirectionBadge } from "../components/TrendsView";
import { UploadModal } from "../components/UploadModal";
import type {
  CrossPlatformResponse,
  ImportCommitResponse,
  ImportPreviewResponse,
  InsightsResponse,
  MatchSuggestionsResponse,
  OutliersResponse,
  OverviewResponse,
} from "../api/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("statistical UI guardrails", () => {
  it("renders structural nulls as — and displays maturing badge in OverviewView", () => {
    const overview: OverviewResponse = {
      dataset_id: "demo",
      filters: { platforms: null, date_from: null, date_to: null },
      total_videos: 10,
      mature_videos: 9,
      maturing_videos: 1,
      total_video_views: 54000,
      median_video_views: 5200,
      median_core_engagement_rate: 7.45,
      median_shares_per_1k: null,
      median_followers_per_1k: null,
      total_page_snapshots: 6,
      platforms: [
        {
          platform: "instagram",
          videos_count: 4,
          mature_videos_count: 3,
          maturing_videos_count: 1,
          total_video_views: 11000,
          median_video_views: 3100,
          median_core_engagement_rate: 6.2,
          median_shares_per_1k: null,
          median_followers_per_1k: null,
          pages_snapshots_count: 2,
          latest_followers_total: 6400,
          total_page_views: 19000,
        },
      ],
      null_rates: {
        videos: { retention_3s_pct: 0.4 },
        pages: { impressions: 0.5 },
      },
    };

    render(<OverviewView data={overview} />);
    expect(screen.getByText("Mature videos median (≥48h)")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText(/Maturing \(<48h\)/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/retention_3s_pct:/)).toBeInTheDocument();
  });

  it("renders retention_3s_pct > 100% accurately with Replay badge and nulls as —", () => {
    const crossData: CrossPlatformResponse = {
      dataset_id: "demo",
      filters: { platforms: null, date_from: null, date_to: null, min_platforms: 2 },
      platform_median_views: { youtube: 5000, instagram: 3000 },
      total_cross_posted: 1,
      items: [
        {
          content_id: "CID-014",
          platforms_count: 2,
          platforms: ["youtube", "instagram"],
          total_views: 33850,
          leader_platform: "youtube",
          relative_spread_ratio: 13.4,
          entries: [
            {
              platform: "youtube",
              video_id: "yo_014",
              title: "DuckDB Local Analytics",
              published_at: "2026-04-27T15:00:00Z",
              views: 32400,
              core_engagement_rate: 7.1,
              shares_per_1k: 10.2,
              followers_per_1k: 26.0,
              retention_3s_pct: 135.4,
              completion_rate_pct: 48.2,
              maturing: false,
              age_days: 28.1,
              relative_views_vs_platform_median: 6.48,
            },
            {
              platform: "instagram",
              video_id: "in_014",
              title: "DuckDB Reels Cut",
              published_at: "2026-05-02T15:00:00Z",
              views: 1450,
              core_engagement_rate: 5.5,
              shares_per_1k: 6.1,
              followers_per_1k: 4.0,
              retention_3s_pct: null,
              completion_rate_pct: null,
              maturing: true,
              age_days: 0.75,
              relative_views_vs_platform_median: 0.48,
            },
          ],
        },
      ],
    };

    render(
      <CrossPlatformView
        data={crossData}
        minPlatforms={2}
        onMinPlatformsChange={() => {}}
      />,
    );

    expect(screen.getByText("135.4%")).toBeInTheDocument();
    expect(screen.getByText("Replay")).toBeInTheDocument();
    expect(screen.getByText("Maturing (18h)")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("enforces insufficient_data guard when n < 5 without trend arrows", () => {
    const { rerender } = render(
      <TrendDirectionBadge direction="insufficient_data" sampleSize={4} />,
    );
    expect(screen.getByText("Insufficient data (n < 5)")).toBeInTheDocument();
    expect(screen.queryByText(/^Up/)).not.toBeInTheDocument();

    rerender(<TrendDirectionBadge direction="up" sampleSize={12} />);
    expect(screen.getByText("Up (n = 12)")).toBeInTheDocument();
  });

  it("separates maturing excluded videos transparently in OutliersView", () => {
    const outliersData: OutliersResponse = {
      dataset_id: "demo",
      filters: { platforms: null },
      threshold_modified_z: 2.5,
      min_age_days: 2.0,
      min_views: 100,
      baselines: [
        {
          platform: "tiktok",
          eligible_count: 19,
          log1p_views_median: 8.75,
          log1p_views_mad: 0.2,
          core_engagement_median: 7.4,
          core_engagement_mad: 0.6,
        },
      ],
      outliers: [
        {
          content_id: "CID-006",
          platform: "tiktok",
          video_id: "ti_006",
          title: "How Data Leakage Ruins ML Models",
          published_at: "2026-03-25T15:00:00Z",
          views: 94500,
          core_engagement_rate: 7.8,
          age_days: 61.1,
          views_modified_z: 8.65,
          engagement_modified_z: 0.45,
          outlier_metrics: ["log1p_views"],
          direction: "high",
        },
      ],
      excluded_maturing: [
        {
          content_id: "CID-020",
          platform: "tiktok",
          video_id: "ti_020",
          title: "Live Benchmark: uv vs pip",
          published_at: "2026-05-25T00:00:00Z",
          collected_at: "2026-05-25T18:00:00Z",
          views: 640,
          age_days: 0.75,
          maturing: true,
          exclusion_reason: "maturing (< 48h old)",
        },
      ],
      excluded_low_views_count: 2,
    };

    render(<OutliersView data={outliersData} />);
    expect(screen.getByText("+8.65")).toBeInTheDocument();
    expect(screen.getByText("Maturing (18h)")).toBeInTheDocument();
    expect(screen.getByText("Live Benchmark: uv vs pip")).toBeInTheDocument();
    expect(screen.getByText(/Excluded low-view videos/)).toHaveTextContent("2");
  });

  it("shows sample_size_n and requires human confirmation notice in InsightsMatcherView", async () => {
    const user = userEvent.setup();
    const onRunMatcher = vi.fn();

    const insightsData: InsightsResponse = {
      dataset_id: "demo",
      filters: { platforms: null },
      total_insights: 1,
      insights: [
        {
          id: "platform-affinity-1",
          type: "platform_affinity",
          title: "CID-014 outperforms 13.4x stronger on youtube vs instagram",
          summary: "Strong divergence relative to platform medians.",
          sample_size_n: 3,
          evidence: { content_id: "CID-014", ratio: 13.4 },
        },
      ],
    };

    const matchData: MatchSuggestionsResponse = {
      dataset_id: "demo",
      unmatched_videos_count: 2,
      suggestions_count: 1,
      suggestions: [
        {
          source_video: {
            video_id: "ig_unmatched_01",
            platform: "instagram",
            title: "Bootstrap Confidence Intervals in 10 Lines of Python",
            published_at: "2026-05-18T16:00:00Z",
            duration_sec: 41,
            content_id: null,
          },
          candidate_video: {
            video_id: "ti_018",
            platform: "tiktok",
            title: "Bootstrap Confidence Intervals in 10 Lines",
            published_at: "2026-05-12T15:00:00Z",
            duration_sec: 40,
            content_id: "CID-018",
          },
          suggested_content_id: "CID-018",
          confidence: 0.85,
          match_reasons: ["title_similarity=0.92", "publish_date_delta_days=6.0"],
          requires_human_confirmation: true,
        },
      ],
    };

    render(
      <InsightsMatcherView
        insightsData={insightsData}
        matchData={matchData}
        matchLoading={false}
        onRunMatcher={onRunMatcher}
      />,
    );

    expect(screen.getByText("n = 3")).toBeInTheDocument();
    expect(
      screen.getByText("Requires human confirmation — never auto-merged"),
    ).toBeInTheDocument();
    expect(screen.getByText("85% conf")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Run Matcher/i }));
    expect(onRunMatcher).toHaveBeenCalledTimes(1);
  });

  it("previews, maps, commits file and renders warnings/errors while auto-selecting dataset", async () => {
    const user = userEvent.setup();
    const onCommitted = vi.fn();

    const previewMock: ImportPreviewResponse = {
      detected_format: "csv",
      source_columns: ["post_id", "titulo", "visualizacoes"],
      inferred_mapping: {
        post_id: "video_id",
        titulo: "title",
        visualizacoes: "views",
      },
      sample_rows: [
        {
          platform: "tiktok",
          video_id: "tt_1",
          title: "Synthetic Demo Video",
          published_at: "2026-12-01T15:00:00Z",
          collected_at: "2026-12-03T18:00:00Z",
          views: 9300,
          likes: 500,
          comments: 12,
          shares: 30,
          saves: null,
          duration_sec: 56,
          retention_3s_pct: null,
        },
      ],
      total_rows: 2,
      valid_rows: 1,
      pages_total_rows: 0,
      pages_valid_rows: 0,
      null_counts: { retention_3s_pct: 1 },
      warnings: [
        {
          row: 2,
          column: "views",
          message: "Approximate shorthand '9,3 mil' normalized to 9300",
        },
      ],
      errors: [
        {
          file: "videos.csv",
          row: 4,
          column: "views",
          message: "Expected integer, got 'bad'",
        },
      ],
    };

    const commitMock: ImportCommitResponse = {
      dataset_id: "ds_test123",
      name: "My Upload",
      raw_rows_processed: 2,
      snapshots_upserted: 1,
      unique_videos: 1,
      overlap_videos_updated: 0,
      pages_upserted: 0,
      warnings: previewMock.warnings,
      errors: previewMock.errors,
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(previewMock), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(commitMock), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(<UploadModal open onClose={() => {}} onCommitted={onCommitted} />);

    expect(screen.getByRole("link", { name: /videos_template\.csv/i })).toHaveAttribute(
      "href",
      expect.stringContaining("/api/v1/templates/videos"),
    );
    expect(screen.getByRole("link", { name: /pages_template\.csv/i })).toHaveAttribute(
      "href",
      expect.stringContaining("/api/v1/templates/pages"),
    );

    const fileInput = screen.getByLabelText(/Primary file/i);
    const sampleFile = new File(["post_id,titulo,visualizacoes\n"], "videos.csv", {
      type: "text/csv",
    });
    await user.upload(fileInput, sampleFile);
    await user.click(screen.getByRole("button", { name: /Preview & Map/i }));

    await waitFor(() => {
      expect(screen.getByText(/Approximate shorthand '9,3 mil'/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/row 4 \/ views/i)).toBeInTheDocument();
    expect(screen.getByText(/retention_3s_pct: 1 null/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Commit Import/i }));

    await waitFor(() => {
      expect(onCommitted).toHaveBeenCalledWith(commitMock);
    });
    expect(screen.getByText(/Imported into/i)).toBeInTheDocument();
  });
});
