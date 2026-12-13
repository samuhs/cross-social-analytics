import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../App";
import { EvolutionView } from "../components/EvolutionView";
import { InsightsMatcherView } from "../components/InsightsMatcherView";
import { UploadModal } from "../components/UploadModal";
import type {
  CrossPlatformResponse,
  DatasetListResponse,
  ImportCommitResponse,
  ImportPreviewResponse,
  InsightsResponse,
  MatchesResponse,
  MatchSuggestionsResponse,
  OverviewResponse,
  SnapshotEvolutionResponse,
} from "../api/types";
import { EMPTY_IMPORT_GUARD_MESSAGE } from "../lib/format";

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("v0.2 Import & Map flow and empty-import guard", () => {
  it("re-runs preview sending column_mapping JSON string when mapping is edited", async () => {
    const user = userEvent.setup();
    const initialPreview: ImportPreviewResponse = {
      detected_format: "csv",
      source_columns: ["custom_views", "post_id"],
      inferred_mapping: { post_id: "video_id" },
      sample_rows: [],
      total_rows: 2,
      valid_rows: 1,
      pages_total_rows: 0,
      pages_valid_rows: 0,
      null_counts: {},
      warnings: [],
      errors: [],
    };
    const remappedPreview: ImportPreviewResponse = {
      ...initialPreview,
      inferred_mapping: { post_id: "video_id", custom_views: "views" },
      valid_rows: 2,
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(initialPreview))
      .mockResolvedValueOnce(jsonResponse(remappedPreview));

    render(<UploadModal open onClose={() => {}} onCommitted={vi.fn()} />);

    const fileInput = screen.getByLabelText(/Primary file/i);
    await user.upload(
      fileInput,
      new File(["custom_views,post_id\n500,tt_1\n"], "raw.csv", { type: "text/csv" }),
    );
    await user.click(screen.getByRole("button", { name: /Preview & Map/i }));

    await waitFor(() => {
      expect(screen.getByLabelText("Map column custom_views")).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText("Map column custom_views"), "views");

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    const secondCallInit = fetchSpy.mock.calls[1]?.[1];
    expect(secondCallInit?.body).toBeInstanceOf(FormData);
    const form = secondCallInit?.body as FormData;
    expect(JSON.parse(String(form.get("column_mapping")))).toEqual({
      post_id: "video_id",
      custom_views: "views",
    });
  });

  it("blocks commit in Step 2 when preview returns 0 rows or 0 valid rows", async () => {
    const user = userEvent.setup();
    const emptyPreview: ImportPreviewResponse = {
      detected_format: "json",
      source_columns: [],
      inferred_mapping: {},
      sample_rows: [],
      total_rows: 0,
      valid_rows: 0,
      pages_total_rows: 0,
      pages_valid_rows: 0,
      null_counts: {},
      warnings: [
        { row: null, column: null, message: "No valid rows recognized in file" },
      ],
      errors: [],
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(emptyPreview));

    render(<UploadModal open onClose={() => {}} onCommitted={vi.fn()} />);
    await user.upload(
      screen.getByLabelText(/Primary file/i),
      new File(['{"unexpected":[]}'], "empty.json", { type: "application/json" }),
    );
    await user.click(screen.getByRole("button", { name: /Preview & Map/i }));

    await waitFor(() => {
      expect(screen.getByText(EMPTY_IMPORT_GUARD_MESSAGE)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Commit Import/i })).toBeDisabled();
  });

  it("maps HTTP 422 from commit to clear inline error without selecting a dataset", async () => {
    const user = userEvent.setup();
    const onCommitted = vi.fn();

    const previewOk: ImportPreviewResponse = {
      detected_format: "json",
      source_columns: ["post_id"],
      inferred_mapping: { post_id: "video_id" },
      sample_rows: [],
      total_rows: 1,
      valid_rows: 1,
      pages_total_rows: 0,
      pages_valid_rows: 0,
      null_counts: {},
      warnings: [],
      errors: [],
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(previewOk))
      .mockResolvedValueOnce(
        jsonResponse({ detail: "No valid rows recognized in file" }, 422),
      );

    render(<UploadModal open onClose={() => {}} onCommitted={onCommitted} />);
    await user.upload(
      screen.getByLabelText(/Primary file/i),
      new File(['[{"post_id":"x"}]'], "bad.json", { type: "application/json" }),
    );
    await user.click(screen.getByRole("button", { name: /Preview & Map/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Commit Import/i })).not.toBeDisabled();
    });

    await user.click(screen.getByRole("button", { name: /Commit Import/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(EMPTY_IMPORT_GUARD_MESSAGE);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("No valid rows recognized in file");
    expect(onCommitted).not.toHaveBeenCalled();
  });

  it("renders commit summary stats on Step 3", async () => {
    const user = userEvent.setup();
    const onCommitted = vi.fn();

    const previewOk: ImportPreviewResponse = {
      detected_format: "json",
      source_columns: ["post_id"],
      inferred_mapping: { post_id: "video_id" },
      sample_rows: [],
      total_rows: 10,
      valid_rows: 10,
      pages_total_rows: 2,
      pages_valid_rows: 2,
      null_counts: {},
      warnings: [],
      errors: [],
    };

    const commitOk: ImportCommitResponse = {
      dataset_id: "ds_weekly_01",
      name: "Weekly Synth",
      raw_rows_processed: 10,
      snapshots_upserted: 10,
      unique_videos: 8,
      overlap_videos_updated: 3,
      pages_upserted: 2,
      warnings: [],
      errors: [],
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(previewOk))
      .mockResolvedValueOnce(jsonResponse(commitOk));

    render(<UploadModal open onClose={() => {}} onCommitted={onCommitted} />);
    await user.upload(
      screen.getByLabelText(/Primary file/i),
      new File(["{}"], "weekly.json", { type: "application/json" }),
    );
    await user.click(screen.getByRole("button", { name: /Preview & Map/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Commit Import/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Commit Import/i }));

    await waitFor(() => {
      expect(onCommitted).toHaveBeenCalledWith(commitOk);
    });
    expect(screen.getByText(/ds_weekly_01/)).toBeInTheDocument();
    expect(screen.getByText("Overlap updated")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });
});

describe("v0.2 EvolutionView", () => {
  it("renders empty state when total_tracked_videos is 0", () => {
    const emptyEvo: SnapshotEvolutionResponse = {
      dataset_id: "demo",
      total_tracked_videos: 0,
      items: [],
    };
    render(<EvolutionView data={emptyEvo} />);
    expect(screen.getByText(/No multi-snapshot evolution tracked yet/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 2 snapshots/i)).toBeInTheDocument();
  });

  it("renders signed delta views, content_id fallback —, and maturing indicator", () => {
    const evoData: SnapshotEvolutionResponse = {
      dataset_id: "ds_evo",
      total_tracked_videos: 2,
      items: [
        {
          platform: "tiktok",
          video_id: "tt_w1",
          title: "SQLite Snapshots Guide",
          content_id: "CID-001",
          snapshot_count: 2,
          prev_collected_at: "2026-12-03T18:00:00Z",
          latest_collected_at: "2026-12-10T18:00:00Z",
          prev_views: 1200,
          latest_views: 6500,
          delta_views: 5300,
          delta_days: 7.0,
          history: [
            {
              collected_at: "2026-12-03T18:00:00Z",
              views: 1200,
              likes: 90,
              comments: 8,
              shares: 14,
              age_days: 1.1,
              maturing: true,
            },
            {
              collected_at: "2026-12-10T18:00:00Z",
              views: 6500,
              likes: 430,
              comments: 28,
              shares: 75,
              age_days: 8.1,
              maturing: false,
            },
          ],
        },
        {
          platform: "instagram",
          video_id: "ig_w2",
          title: "Short Reel Adjustment",
          content_id: null,
          snapshot_count: 2,
          prev_collected_at: "2026-12-03T18:00:00Z",
          latest_collected_at: "2026-12-10T18:00:00Z",
          prev_views: 500,
          latest_views: 480,
          delta_views: -20,
          delta_days: 7.0,
          history: [
            {
              collected_at: "2026-12-03T18:00:00Z",
              views: 500,
              likes: 30,
              comments: 2,
              shares: 3,
              age_days: 4.0,
              maturing: false,
            },
            {
              collected_at: "2026-12-10T18:00:00Z",
              views: 480,
              likes: 30,
              comments: 2,
              shares: 3,
              age_days: 11.0,
              maturing: false,
            },
          ],
        },
      ],
    };

    render(<EvolutionView data={evoData} />);
    expect(screen.getAllByText("+5,300").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("-20")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText(/Includes maturing observation/i)).toBeInTheDocument();
  });
});

describe("v0.2 Persisted Assisted Matcher and Saved Datasets Manager", () => {
  it("renders Decided links panel and rolls back optimistic removal if Confirm fails", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error("422 Video missing"));

    const insights: InsightsResponse = {
      dataset_id: "ds_1",
      filters: { platforms: null },
      total_insights: 0,
      insights: [],
    };
    const suggestions: MatchSuggestionsResponse = {
      dataset_id: "ds_1",
      unmatched_videos_count: 2,
      suggestions_count: 1,
      suggestions: [
        {
          source_video: {
            video_id: "tt_u1",
            platform: "tiktok",
            title: "Caching Tips",
            published_at: "2026-12-01T15:00:00Z",
            duration_sec: 45,
            content_id: null,
          },
          candidate_video: {
            video_id: "yt_u1",
            platform: "youtube",
            title: "Caching Tips #shorts",
            published_at: "2026-12-01T16:00:00Z",
            duration_sec: 45,
            content_id: null,
          },
          suggested_content_id: null,
          confidence: 0.91,
          match_reasons: ["title_similarity=0.95"],
          requires_human_confirmation: true,
        },
      ],
    };
    const matches: MatchesResponse = {
      dataset_id: "ds_1",
      confirmed_links: [
        {
          platform: "tiktok",
          video_id: "tt_c1",
          content_id: "CID-001",
          updated_at: "2026-12-10T19:00:00Z",
        },
        {
          platform: "instagram",
          video_id: "ig_c1",
          content_id: "CID-001",
          updated_at: "2026-12-10T19:00:00Z",
        },
      ],
      rejected_pairs: [
        {
          a_platform: "instagram",
          a_video_id: "ig_x",
          b_platform: "tiktok",
          b_video_id: "tt_y",
          rejected_at: "2026-12-10T19:05:00Z",
        },
      ],
    };

    render(
      <InsightsMatcherView
        insightsData={insights}
        matchData={suggestions}
        matchesData={matches}
        matchLoading={false}
        onRunMatcher={vi.fn()}
        onConfirmMatch={onConfirm}
        onRejectMatch={vi.fn()}
      />,
    );

    expect(screen.getByText("Decided links")).toBeInTheDocument();
    expect(screen.getByText("CID-001")).toBeInTheDocument();
    expect(screen.getByText("ig_x")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Confirm match tt_u1 and yt_u1/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("422 Video missing");
    });
    // Rolled back — suggestion is visible again
    expect(screen.getByText("Caching Tips")).toBeInTheDocument();
  });

  it("sends exact confirm/reject payloads, refetches analytics, and guards dataset deletion (hidden for demo)", async () => {
    const user = userEvent.setup();

    const datasetsList: DatasetListResponse = {
      datasets: [
        {
          dataset_id: "demo",
          name: "Synthetic Demo Dataset",
          created_at: "2026-12-01T00:00:00Z",
          pages_row_count: 6,
          videos_row_count: 20,
          unique_videos: 20,
          platforms: ["tiktok", "youtube", "instagram"],
          is_demo: true,
        },
        {
          dataset_id: "ds_custom",
          name: "Custom Weekly",
          created_at: "2026-12-10T00:00:00Z",
          pages_row_count: 0,
          videos_row_count: 4,
          unique_videos: 4,
          snapshot_dates: ["2026-12-03", "2026-12-10"],
          platforms: ["tiktok", "youtube"],
          is_demo: false,
        },
      ],
    };

    const overviewStub: OverviewResponse = {
      dataset_id: "demo",
      filters: { platforms: null, date_from: null, date_to: null },
      total_videos: 4,
      mature_videos: 4,
      maturing_videos: 0,
      total_video_views: 10000,
      median_video_views: 2500,
      median_core_engagement_rate: 7.0,
      median_shares_per_1k: 10.0,
      median_followers_per_1k: 5.0,
      total_page_snapshots: 0,
      platforms: [],
      null_rates: {},
    };

    const crossStub: CrossPlatformResponse = {
      dataset_id: "ds_custom",
      filters: { platforms: null, date_from: null, date_to: null, min_platforms: 2 },
      platform_median_views: {},
      total_cross_posted: 1,
      items: [],
    };

    const insightsStub: InsightsResponse = {
      dataset_id: "ds_custom",
      filters: { platforms: null },
      total_insights: 0,
      insights: [],
    };

    const suggestionsStub: MatchSuggestionsResponse = {
      dataset_id: "ds_custom",
      unmatched_videos_count: 3,
      suggestions_count: 2,
      suggestions: [
        {
          source_video: {
            video_id: "tt_a",
            platform: "tiktok",
            title: "Clip A",
            published_at: "2026-12-01T15:00:00Z",
            duration_sec: 40,
            content_id: null,
          },
          candidate_video: {
            video_id: "yt_a",
            platform: "youtube",
            title: "Clip A Shorts",
            published_at: "2026-12-01T16:00:00Z",
            duration_sec: 40,
            content_id: null,
          },
          suggested_content_id: null,
          confidence: 0.9,
          match_reasons: ["title_similarity=0.95"],
          requires_human_confirmation: true,
        },
        {
          source_video: {
            video_id: "tt_b",
            platform: "tiktok",
            title: "Clip B",
            published_at: "2026-12-02T15:00:00Z",
            duration_sec: 35,
            content_id: null,
          },
          candidate_video: {
            video_id: "ig_b",
            platform: "instagram",
            title: "Clip B Other",
            published_at: "2026-12-02T16:00:00Z",
            duration_sec: 36,
            content_id: null,
          },
          suggested_content_id: null,
          confidence: 0.6,
          match_reasons: ["publish_date_delta_days=0.0"],
          requires_human_confirmation: true,
        },
      ],
    };

    const matchesStub: MatchesResponse = {
      dataset_id: "ds_custom",
      confirmed_links: [],
      rejected_pairs: [],
    };

    const calls: { url: string; method: string; body?: string }[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : undefined;
      calls.push({ url, method, body });

      if (url.endsWith("/api/v1/datasets") && method === "GET") {
        return jsonResponse(datasetsList);
      }
      if (url.includes("/api/v1/datasets/ds_custom") && method === "DELETE") {
        return jsonResponse({ deleted: true, dataset_id: "ds_custom" });
      }
      if (url.includes("/overview")) {
        return jsonResponse(overviewStub);
      }
      if (url.includes("/cross-platform")) {
        return jsonResponse(crossStub);
      }
      if (url.includes("/insights")) {
        return jsonResponse(insightsStub);
      }
      if (url.includes("/match-suggestions")) {
        return jsonResponse(suggestionsStub);
      }
      if (url.includes("/matches")) {
        return jsonResponse(matchesStub);
      }
      if (url.includes("/match-confirmations")) {
        const parsed = body ? (JSON.parse(body) as { confirm?: unknown; reject?: unknown }) : {};
        return jsonResponse({
          dataset_id: "ds_custom",
          action: parsed.confirm ? "confirm" : "reject",
          content_id: parsed.confirm ? "CID-001" : null,
          confirmed_links: [],
          rejected_pair: null,
        });
      }
      return jsonResponse({});
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText("Select dataset")).toBeInTheDocument();
    });

    // Demo dataset is NEVER deletable in UI
    expect(screen.queryByLabelText("Delete selected dataset")).not.toBeInTheDocument();

    // Switch to custom dataset -> Delete button becomes visible
    await user.selectOptions(screen.getByLabelText("Select dataset"), "ds_custom");
    await waitFor(() => {
      expect(screen.getByLabelText("Delete selected dataset")).toBeInTheDocument();
    });

    // Navigate to Insights & Matcher, Confirm one and Reject one
    await user.click(screen.getByRole("button", { name: /Insights & Matcher/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Confirm match tt_a and yt_a/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Confirm match tt_a and yt_a/i }));
    await waitFor(() => {
      expect(calls.some((c) => c.url.includes("/match-confirmations"))).toBe(true);
    });

    const confirmCall = calls.find(
      (c) => c.url.includes("/match-confirmations") && c.body?.includes("confirm"),
    );
    expect(JSON.parse(confirmCall?.body ?? "{}")).toEqual({
      confirm: {
        content_id: null,
        videos: [
          { platform: "tiktok", video_id: "tt_a" },
          { platform: "youtube", video_id: "yt_a" },
        ],
      },
    });
    // Refetched cross-platform & overview after confirmation
    expect(calls.some((c) => c.url.includes("/ds_custom/cross-platform"))).toBe(true);

    await user.click(screen.getByRole("button", { name: /Reject match tt_b and ig_b/i }));
    await waitFor(() => {
      expect(
        calls.some((c) => c.url.includes("/match-confirmations") && c.body?.includes("reject")),
      ).toBe(true);
    });
    const rejectCall = calls.find(
      (c) => c.url.includes("/match-confirmations") && c.body?.includes("reject"),
    );
    expect(JSON.parse(rejectCall?.body ?? "{}")).toEqual({
      reject: {
        source: { platform: "tiktok", video_id: "tt_b" },
        target: { platform: "instagram", video_id: "ig_b" },
      },
    });

    // Test guarded deletion behind explicit confirm dialog
    await user.click(screen.getByLabelText("Delete selected dataset"));
    expect(screen.getByText(/Delete saved dataset\?/i)).toBeInTheDocument();
    // Clicking Cancel does not send DELETE
    await user.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);

    // Re-open and Confirm Delete
    await user.click(screen.getByLabelText("Delete selected dataset"));
    await user.click(screen.getByRole("button", { name: /Confirm Delete/i }));
    await waitFor(() => {
      expect(
        calls.some((c) => c.method === "DELETE" && c.url.includes("/api/v1/datasets/ds_custom")),
      ).toBe(true);
    });
  });
});
