import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  BarChart3,
  GitCompare,
  Layers,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  TrendingUp,
  Upload,
} from "lucide-react";

import { apiClient, ApiError } from "./api/client";
import type {
  CrossPlatformResponse,
  DatasetSummary,
  Granularity,
  InsightsResponse,
  MatchSuggestionsRequest,
  MatchSuggestionsResponse,
  OutliersResponse,
  OverviewResponse,
  Platform,
  TrendsResponse,
  UploadResponse,
} from "./api/types";
import { CrossPlatformView } from "./components/CrossPlatformView";
import { InsightsMatcherView } from "./components/InsightsMatcherView";
import { PanelTransition } from "./components/MotionPrimitives";
import { OutliersView } from "./components/OutliersView";
import { OverviewView } from "./components/OverviewView";
import { PlatformIcon } from "./components/PlatformBadge";
import { TrendsView } from "./components/TrendsView";
import { UploadModal } from "./components/UploadModal";
import { ALL_PLATFORMS, PAGE_METRICS, PLATFORM_META, VIDEO_METRICS } from "./lib/format";

type ViewId = "overview" | "cross-platform" | "trends" | "outliers" | "insights";

const NAV_TABS: { id: ViewId; label: string; icon: typeof BarChart3 }[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "cross-platform", label: "Cross-Platform", icon: GitCompare },
  { id: "trends", label: "Trends", icon: TrendingUp },
  { id: "outliers", label: "Outliers", icon: Layers },
  { id: "insights", label: "Insights & Matcher", icon: Sparkles },
];

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeView, setActiveView] = useState<ViewId>("overview");
  const [uploadOpen, setUploadOpen] = useState(false);

  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [datasetId, setDatasetId] = useState<string>("demo");

  const [platforms, setPlatforms] = useState<Platform[]>([...ALL_PLATFORMS]);
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [minPlatforms, setMinPlatforms] = useState<number>(2);
  const [trendGranularity, setTrendGranularity] = useState<Granularity>("video");
  const [trendMetric, setTrendMetric] = useState<string>("views");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [crossPlatform, setCrossPlatform] = useState<CrossPlatformResponse | null>(null);
  const [trends, setTrends] = useState<TrendsResponse | null>(null);
  const [outliers, setOutliers] = useState<OutliersResponse | null>(null);
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [matchSuggestions, setMatchSuggestions] = useState<MatchSuggestionsResponse | null>(null);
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
    } catch {
      // handled by primary view fetch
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
      } else if (activeView === "outliers") {
        const res = await apiClient.getOutliers(datasetId, {
          platforms: activePlatforms,
        });
        setOutliers(res);
      } else if (activeView === "insights") {
        const [insRes, matchRes] = await Promise.all([
          apiClient.getInsights(datasetId, { platforms: activePlatforms }),
          apiClient.postMatchSuggestions(datasetId),
        ]);
        setInsights(insRes);
        setMatchSuggestions(matchRes);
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
  ]);

  useEffect(() => {
    void fetchActiveData();
  }, [fetchActiveData]);

  function togglePlatform(plat: Platform) {
    setPlatforms((prev) => {
      if (prev.includes(plat)) {
        if (prev.length === 1) {
          return prev; // keep at least one platform selected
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
    setMatchLoading(true);
    try {
      const res = await apiClient.postMatchSuggestions(datasetId, params);
      setMatchSuggestions(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to run matcher.");
    } finally {
      setMatchLoading(false);
    }
  }

  function handleUploaded(result: UploadResponse) {
    void loadDatasets();
    setDatasetId(result.dataset_id);
  }

  function resetFilters() {
    setPlatforms([...ALL_PLATFORMS]);
    setDateFrom("");
    setDateTo("");
  }

  const currentDataset = datasets.find((d) => d.dataset_id === datasetId);
  const filtersDirty =
    platforms.length < ALL_PLATFORMS.length || dateFrom !== "" || dateTo !== "";

  return (
    <div className="min-h-screen">
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-sm"
        style={{
          backgroundColor: "color-mix(in srgb, var(--canvas) 92%, transparent)",
          borderColor: "var(--hairline)",
        }}
      >
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-md text-xs font-bold tracking-tight text-white"
              style={{ backgroundColor: "var(--ink)" }}
            >
              CS
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
                  Cross-Social Analytics
                </h1>
                {currentDataset?.is_demo !== false && datasetId === "demo" && (
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      color: "var(--accent)",
                    }}
                  >
                    Demo
                  </span>
                )}
              </div>
              <p className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
                TikTok · YouTube Shorts · Instagram
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select dataset"
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
              className="max-w-[200px] truncate rounded-md px-2.5 py-1.5 text-xs font-medium outline-none"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline-strong)",
                color: "var(--ink)",
              }}
            >
              {datasets.length === 0 ? (
                <option value="demo">Synthetic Demo Dataset</option>
              ) : (
                datasets.map((ds) => (
                  <option key={ds.dataset_id} value={ds.dataset_id}>
                    {ds.name} ({ds.videos_row_count}v)
                  </option>
                ))
              )}
            </select>

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: "var(--accent)" }}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload CSV</span>
            </motion.button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
              aria-label="Toggle color theme"
              className="rounded-md p-1.5 transition-colors"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline-strong)",
                color: "var(--ink)",
              }}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Dashboard views"
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg p-1"
            style={{
              backgroundColor: "var(--surface-subtle)",
              border: "1px solid var(--hairline)",
            }}
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className="relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
                >
                  {active && (
                    <motion.span
                      layoutId="active-nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-md"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--hairline-strong)",
                      }}
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Platform filters">
              {ALL_PLATFORMS.map((plat) => {
                const selected = platforms.includes(plat);
                const meta = PLATFORM_META[plat];
                return (
                  <motion.button
                    key={plat}
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => togglePlatform(plat)}
                    aria-pressed={selected}
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-opacity"
                    style={{
                      backgroundColor: selected ? "var(--surface)" : "var(--surface-subtle)",
                      border: `1px solid ${selected ? meta.cssVar : "var(--hairline)"}`,
                      color: selected ? "var(--ink)" : "var(--ink-faint)",
                      opacity: selected ? 1 : 0.65,
                    }}
                  >
                    <PlatformIcon platform={plat} size={13} />
                    <span>{meta.label}</span>
                  </motion.button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Date from"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="font-mono-num rounded-md px-2 py-1 text-xs outline-none"
                style={{
                  backgroundColor: "var(--surface)",
                  border: "1px solid var(--hairline-strong)",
                  color: "var(--ink)",
                }}
              />
              <span className="text-xs" style={{ color: "var(--ink-faint)" }}>
                to
              </span>
              <input
                type="date"
                aria-label="Date to"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="font-mono-num rounded-md px-2 py-1 text-xs outline-none"
                style={{
                  backgroundColor: "var(--surface)",
                  border: "1px solid var(--hairline-strong)",
                  color: "var(--ink)",
                }}
              />
              {filtersDirty && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-opacity hover:opacity-80"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {error && (
          <div
            className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-3 text-xs"
            style={{
              backgroundColor: "var(--crimson-soft)",
              color: "var(--crimson)",
            }}
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchActiveData()}
              className="rounded px-2.5 py-1 font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}

        {loading &&
        !(
          (activeView === "overview" && overview) ||
          (activeView === "cross-platform" && crossPlatform) ||
          (activeView === "trends" && trends) ||
          (activeView === "outliers" && outliers) ||
          (activeView === "insights" && insights)
        ) ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="editorial-card h-32 animate-pulse"
                style={{ backgroundColor: "var(--surface-subtle)" }}
              />
            ))}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {activeView === "overview" && overview && (
              <PanelTransition panelKey={`overview-${datasetId}`}>
                <OverviewView data={overview} />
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
                  matchLoading={matchLoading}
                  onRunMatcher={(params) => void handleRunMatcher(params)}
                />
              </PanelTransition>
            )}
          </AnimatePresence>
        )}
      </main>

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={handleUploaded}
      />
    </div>
  );
}
