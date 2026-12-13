import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  BarChart3,
  GitCompare,
  Layers,
  Sparkles,
  TrendingUp,
} from "lucide-react";

import { apiClient, ApiError } from "./api/client";
import type {
  CrossPlatformResponse,
  DatasetSummary,
  Granularity,
  ImportCommitResponse,
  InsightsResponse,
  MatchesResponse,
  MatchSuggestionItem,
  MatchSuggestionsRequest,
  MatchSuggestionsResponse,
  OutliersResponse,
  OverviewResponse,
  Platform,
  SnapshotEvolutionResponse,
  TrendsResponse,
} from "./api/types";
import { CrossPlatformView } from "./components/CrossPlatformView";
import { EvolutionView } from "./components/EvolutionView";
import { InsightsMatcherView } from "./components/InsightsMatcherView";
import { PanelTransition } from "./components/MotionPrimitives";
import { OutliersView } from "./components/OutliersView";
import { OverviewView } from "./components/OverviewView";
import { TrendsView } from "./components/TrendsView";
import { UploadModal } from "./components/UploadModal";
import { AppShell, ErrorState, LoadingSkeleton, type NavItem } from "./ds";
import { ALL_PLATFORMS, formatInt, PAGE_METRICS, VIDEO_METRICS } from "./lib/format";

type ViewId = "overview" | "cross-platform" | "trends" | "evolution" | "outliers" | "insights";

const NAV_TABS: (NavItem & { id: ViewId })[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "cross-platform", label: "Cross-Platform", icon: GitCompare },
  { id: "trends", label: "Trends", icon: TrendingUp },
  { id: "evolution", label: "Evolution", icon: Activity },
  { id: "outliers", label: "Outliers", icon: Layers },
  { id: "insights", label: "Insights & Matcher", icon: Sparkles },
];

const DEFAULT_MATCHER_PARAMS: MatchSuggestionsRequest = {
  max_date_delta_days: 14,
  max_duration_delta_sec: 3.0,
  min_confidence: 0.45,
};

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeView, setActiveView] = useState<ViewId>("overview");
  const [uploadOpen, setUploadOpen] = useState(false);

  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [datasetId, setDatasetId] = useState<string>("demo");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [platforms, setPlatforms] = useState<Platform[]>([...ALL_PLATFORMS]);
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [minPlatforms, setMinPlatforms] = useState<number>(2);
  const [trendGranularity, setTrendGranularity] = useState<Granularity>("video");
  const [trendMetric, setTrendMetric] = useState<string>("views");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [crossPlatform, setCrossPlatform] = useState<CrossPlatformResponse | null>(null);
  const [trends, setTrends] = useState<TrendsResponse | null>(null);
  const [evolution, setEvolution] = useState<SnapshotEvolutionResponse | null>(null);
  const [outliers, setOutliers] = useState<OutliersResponse | null>(null);
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [matchSuggestions, setMatchSuggestions] = useState<MatchSuggestionsResponse | null>(null);
  const [matchesData, setMatchesData] = useState<MatchesResponse | null>(null);
  const [matcherParams, setMatcherParams] = useState<MatchSuggestionsRequest>(
    DEFAULT_MATCHER_PARAMS,
  );
  const [matchLoading, setMatchLoading] = useState(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const loadDatasets = useCallback(async () => {
    try {
      const list = await apiClient.listDatasets();
      setDatasets(list.datasets);
      return list.datasets;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    void loadDatasets();
  }, [loadDatasets]);

  const fetchActiveData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const activePlatforms = platforms.length === ALL_PLATFORMS.length ? undefined : platforms;

    try {
      if (activeView === "overview") {
        const res = await apiClient.getOverview(datasetId, {
          platforms: activePlatforms,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        });
        setOverview(res);
      } else if (activeView === "cross-platform") {
        const res = await apiClient.getCrossPlatform(datasetId, {
          platforms: activePlatforms,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          minPlatforms,
        });
        setCrossPlatform(res);
      } else if (activeView === "trends") {
        const res = await apiClient.getTrends(datasetId, {
          platforms: activePlatforms,
          metric: trendMetric,
          granularity: trendGranularity,
        });
        setTrends(res);
      } else if (activeView === "evolution") {
        const res = await apiClient.getSnapshotEvolution(datasetId);
        setEvolution(res);
      } else if (activeView === "outliers") {
        const res = await apiClient.getOutliers(datasetId, {
          platforms: activePlatforms,
        });
        setOutliers(res);
      } else if (activeView === "insights") {
        const [insRes, matchRes, decidedRes] = await Promise.all([
          apiClient.getInsights(datasetId, { platforms: activePlatforms }),
          apiClient.postMatchSuggestions(datasetId, matcherParams),
          apiClient.getMatches(datasetId),
        ]);
        setInsights(insRes);
        setMatchSuggestions(matchRes);
        setMatchesData(decidedRes);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Could not reach the analytics backend API.");
      }
    } finally {
      setLoading(false);
    }
  }, [
    activeView,
    datasetId,
    platforms,
    dateFrom,
    dateTo,
    minPlatforms,
    trendMetric,
    trendGranularity,
    matcherParams,
  ]);

  useEffect(() => {
    void fetchActiveData();
  }, [fetchActiveData]);

  function togglePlatform(plat: Platform) {
    setPlatforms((prev) => {
      if (prev.includes(plat)) {
        if (prev.length === 1) {
          return prev;
        }
        return prev.filter((p) => p !== plat);
      }
      return [...prev, plat];
    });
  }

  function handleGranularityChange(next: Granularity) {
    setTrendGranularity(next);
    const validSet = next === "video" ? VIDEO_METRICS : PAGE_METRICS;
    if (!validSet.some((m) => m.value === trendMetric)) {
      setTrendMetric("views");
    }
  }

  async function handleRunMatcher(params: MatchSuggestionsRequest) {
    setMatcherParams(params);
    setMatchLoading(true);
    try {
      const [sugRes, decidedRes] = await Promise.all([
        apiClient.postMatchSuggestions(datasetId, params),
        apiClient.getMatches(datasetId),
      ]);
      setMatchSuggestions(sugRes);
      setMatchesData(decidedRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to run matcher.");
    } finally {
      setMatchLoading(false);
    }
  }

  async function refreshAfterMatchDecision() {
    const activePlatforms = platforms.length === ALL_PLATFORMS.length ? undefined : platforms;
    const [sugRes, decidedRes, cpRes, ovRes] = await Promise.all([
      apiClient.postMatchSuggestions(datasetId, matcherParams),
      apiClient.getMatches(datasetId),
      apiClient.getCrossPlatform(datasetId, {
        platforms: activePlatforms,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        minPlatforms,
      }),
      apiClient.getOverview(datasetId, {
        platforms: activePlatforms,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
    ]);
    setMatchSuggestions(sugRes);
    setMatchesData(decidedRes);
    setCrossPlatform(cpRes);
    setOverview(ovRes);
  }

  async function handleConfirmMatch(sug: MatchSuggestionItem) {
    await apiClient.confirmOrRejectMatch(datasetId, {
      confirm: {
        content_id: null,
        videos: [
          { platform: sug.source_video.platform, video_id: sug.source_video.video_id },
          { platform: sug.candidate_video.platform, video_id: sug.candidate_video.video_id },
        ],
      },
    });
    await refreshAfterMatchDecision();
  }

  async function handleRejectMatch(sug: MatchSuggestionItem) {
    await apiClient.confirmOrRejectMatch(datasetId, {
      reject: {
        source: { platform: sug.source_video.platform, video_id: sug.source_video.video_id },
        target: { platform: sug.candidate_video.platform, video_id: sug.candidate_video.video_id },
      },
    });
    await refreshAfterMatchDecision();
  }

  function handleCommitted(result: ImportCommitResponse) {
    void loadDatasets();
    if (result.dataset_id === datasetId) {
      void fetchActiveData();
    } else {
      setDatasetId(result.dataset_id);
    }
  }

  async function handleConfirmDeleteDataset() {
    if (!currentDataset || currentDataset.is_demo || currentDataset.dataset_id === "demo") {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await apiClient.deleteDataset(currentDataset.dataset_id);
      const updatedList = await loadDatasets();
      setDeleteDialogOpen(false);
      const fallback =
        updatedList.find((d) => d.is_demo)?.dataset_id ?? updatedList[0]?.dataset_id ?? "demo";
      setDatasetId(fallback);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to delete dataset.");
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  function resetFilters() {
    setPlatforms([...ALL_PLATFORMS]);
    setDateFrom("");
    setDateTo("");
  }

  const currentDataset = datasets.find((d) => d.dataset_id === datasetId);
  const canDeleteCurrentDataset =
    currentDataset !== undefined && !currentDataset.is_demo && currentDataset.dataset_id !== "demo";
  const filtersDirty =
    platforms.length < ALL_PLATFORMS.length || dateFrom !== "" || dateTo !== "";

  const activeNav = NAV_TABS.find((t) => t.id === activeView) ?? NAV_TABS[0];
  const videoCount = currentDataset?.unique_videos ?? currentDataset?.videos_row_count;
  const snapshotCount = currentDataset?.raw_observations ?? currentDataset?.videos_row_count;
  const contextChip =
    videoCount !== undefined && snapshotCount !== undefined
      ? `${formatInt(videoCount)} vídeos · ${formatInt(snapshotCount)} snapshots`
      : undefined;

  const hasCurrentData =
    (activeView === "overview" && overview !== null) ||
    (activeView === "cross-platform" && crossPlatform !== null) ||
    (activeView === "trends" && trends !== null) ||
    (activeView === "evolution" && evolution !== null) ||
    (activeView === "outliers" && outliers !== null) ||
    (activeView === "insights" && insights !== null);

  return (
    <>
      <AppShell
        navItems={NAV_TABS}
        activeView={activeView}
        onSelectView={(id) => setActiveView(id as ViewId)}
        pageTitle={activeNav?.label ?? "Overview"}
        contextChip={contextChip}
        datasets={datasets}
        datasetId={datasetId}
        onDatasetChange={setDatasetId}
        onRequestDeleteDataset={
          canDeleteCurrentDataset ? () => setDeleteDialogOpen(true) : undefined
        }
        onOpenImport={() => setUploadOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
        platforms={platforms}
        onTogglePlatform={togglePlatform}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        filtersDirty={filtersDirty}
        onResetFilters={resetFilters}
      >
        {error && (
          <div className="mb-6">
            <ErrorState message={error} onRetry={() => void fetchActiveData()} />
          </div>
        )}

        {loading && !hasCurrentData ? (
          <LoadingSkeleton variant={activeView === "overview" ? "overview" : "kpi"} />
        ) : (
          <AnimatePresence mode="wait">
            {activeView === "overview" && overview && (
              <PanelTransition panelKey={`overview-${datasetId}`}>
                <OverviewView data={overview} onResetFilters={resetFilters} />
              </PanelTransition>
            )}
            {activeView === "cross-platform" && crossPlatform && (
              <PanelTransition panelKey={`cross-${datasetId}`}>
                <CrossPlatformView
                  data={crossPlatform}
                  minPlatforms={minPlatforms}
                  onMinPlatformsChange={setMinPlatforms}
                />
              </PanelTransition>
            )}
            {activeView === "trends" && trends && (
              <PanelTransition panelKey={`trends-${datasetId}`}>
                <TrendsView
                  data={trends}
                  metric={trendMetric}
                  granularity={trendGranularity}
                  onMetricChange={setTrendMetric}
                  onGranularityChange={handleGranularityChange}
                />
              </PanelTransition>
            )}
            {activeView === "evolution" && evolution && (
              <PanelTransition panelKey={`evolution-${datasetId}`}>
                <EvolutionView data={evolution} platforms={platforms} />
              </PanelTransition>
            )}
            {activeView === "outliers" && outliers && (
              <PanelTransition panelKey={`outliers-${datasetId}`}>
                <OutliersView data={outliers} />
              </PanelTransition>
            )}
            {activeView === "insights" && insights && (
              <PanelTransition panelKey={`insights-${datasetId}`}>
                <InsightsMatcherView
                  insightsData={insights}
                  matchData={matchSuggestions}
                  matchesData={matchesData}
                  matchLoading={matchLoading}
                  onRunMatcher={(params) => void handleRunMatcher(params)}
                  onConfirmMatch={handleConfirmMatch}
                  onRejectMatch={handleRejectMatch}
                />
              </PanelTransition>
            )}
          </AnimatePresence>
        )}
      </AppShell>

      <UploadModal
        open={uploadOpen}
        datasets={datasets}
        onClose={() => setUploadOpen(false)}
        onCommitted={handleCommitted}
      />

      <AnimatePresence>
        {deleteDialogOpen && canDeleteCurrentDataset && currentDataset && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dataset-title"
            onClick={() => !deleting && setDeleteDialogOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="ds-card w-full max-w-md p-6"
              style={{
                borderRadius: "var(--r-lg)",
                boxShadow: "var(--shadow-pop)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <h2
                id="delete-dataset-title"
                className="ds-h2"
                style={{ color: "var(--ink)" }}
              >
                Delete saved dataset?
              </h2>
              <p className="mt-2 text-[14px] leading-[20px]" style={{ color: "var(--muted)" }}>
                This permanently removes{" "}
                <strong style={{ color: "var(--ink)" }}>{currentDataset.name}</strong> (
                <span className="font-mono-num">{currentDataset.dataset_id}</span>) along with all
                of its snapshots, confirmed links, and rejected match pairs from SQLite.
              </p>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteDialogOpen(false)}
                  className="ds-btn px-3.5 text-[14px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface)",
                    border: "1px solid var(--line-strong)",
                    color: "var(--ink)",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDeleteDataset()}
                  className="ds-btn px-3.5 text-[14px] font-medium text-white cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--err)",
                    border: "1px solid transparent",
                  }}
                >
                  {deleting ? "Deleting…" : "Confirm Delete"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
