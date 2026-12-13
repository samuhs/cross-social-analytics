import { useState } from "react";
import { motion } from "motion/react";
import { ChevronDown, ChevronUp, GitCompareArrows, RefreshCw, ShieldCheck } from "lucide-react";

import type {
  InsightsResponse,
  InsightType,
  MatchSuggestionsRequest,
  MatchSuggestionsResponse,
} from "../api/types";
import { formatDateShort } from "../lib/format";
import { SectionHeader } from "./MotionPrimitives";
import { PlatformBadge } from "./PlatformBadge";

interface InsightsMatcherViewProps {
  insightsData: InsightsResponse;
  matchData: MatchSuggestionsResponse | null;
  matchLoading: boolean;
  onRunMatcher: (params: MatchSuggestionsRequest) => void;
}

const INSIGHT_FILTERS: { value: "all" | InsightType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "platform_affinity", label: "Platform Affinity" },
  { value: "hook_vs_depth", label: "Hook vs Depth" },
  { value: "top_conversion", label: "Top Conversion" },
];

const TYPE_LABELS: Record<InsightType, string> = {
  platform_affinity: "Platform Affinity",
  hook_vs_depth: "Hook vs Depth",
  top_conversion: "Top Conversion",
};

export function InsightsMatcherView({
  insightsData,
  matchData,
  matchLoading,
  onRunMatcher,
}: InsightsMatcherViewProps) {
  const [filter, setFilter] = useState<"all" | InsightType>("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [maxDateDelta, setMaxDateDelta] = useState(14);
  const [maxDurationDelta, setMaxDurationDelta] = useState(3);
  const [minConfidence, setMinConfidence] = useState(0.45);

  const visibleInsights =
    filter === "all"
      ? insightsData.insights
      : insightsData.insights.filter((i) => i.type === filter);

  function toggleEvidence(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-8">
      <section>
        <SectionHeader
          title="Automatic Insights"
          subtitle="Evidence-backed findings across platform affinity, hook vs. depth, and conversion leaders. Metrics are never fabricated when source fields are null."
          action={
            <div
              className="inline-flex flex-wrap items-center rounded-md p-0.5 text-xs"
              style={{
                backgroundColor: "var(--surface-subtle)",
                border: "1px solid var(--hairline)",
              }}
              role="group"
              aria-label="Filter insights by type"
            >
              {INSIGHT_FILTERS.map((f) => {
                const active = filter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFilter(f.value)}
                    className="relative rounded px-2.5 py-1 font-medium"
                    style={{ color: active ? "var(--ink)" : "var(--ink-muted)" }}
                  >
                    {active && (
                      <motion.span
                        layoutId="insight-filter-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline-strong)",
                        }}
                      />
                    )}
                    <span className="relative z-10">{f.label}</span>
                  </button>
                );
              })}
            </div>
          }
        />

        {visibleInsights.length === 0 ? (
          <div className="editorial-card p-6 text-center text-sm" style={{ color: "var(--ink-muted)" }}>
            No insights for the selected category and platform filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {visibleInsights.map((ins) => {
              const isExpanded = Boolean(expandedIds[ins.id]);
              return (
                <motion.article
                  key={ins.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                  className="editorial-card flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {TYPE_LABELS[ins.type]}
                      </span>
                      <span
                        className="font-mono-num rounded px-2 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: "var(--surface-subtle)",
                          color: "var(--ink-muted)",
                        }}
                      >
                        n = {ins.sample_size_n}
                      </span>
                    </div>

                    <h3
                      className="mt-2.5 text-sm font-semibold leading-snug"
                      style={{ color: "var(--ink)" }}
                    >
                      {ins.title}
                    </h3>
                    <p
                      className="mt-1.5 text-xs leading-relaxed"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {ins.summary}
                    </p>
                  </div>

                  <div className="mt-4 border-t pt-3" style={{ borderColor: "var(--hairline)" }}>
                    <button
                      type="button"
                      onClick={() => toggleEvidence(ins.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
                      style={{ color: "var(--accent)" }}
                    >
                      <span>{isExpanded ? "Hide evidence" : "Inspect evidence"}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {isExpanded && (
                      <pre
                        className="editorial-subcard font-mono-num mt-2.5 max-h-56 overflow-auto p-3 text-[11px] leading-relaxed"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {JSON.stringify(ins.evidence, null, 2)}
                      </pre>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </section>

      <section className="editorial-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <GitCompareArrows className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <h3 className="text-base font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
                Assisted Cross-Platform Matcher
              </h3>
              <span
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--amber-soft)",
                  color: "var(--amber)",
                }}
              >
                <ShieldCheck className="h-3 w-3" />
                Requires human confirmation — never auto-merged
              </span>
            </div>
            <p className="mt-1 text-xs" style={{ color: "var(--ink-muted)" }}>
              Suggests cross-platform candidates for videos missing content_id using normalized
              title similarity, publish date window, and duration proximity.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="matcher-date-delta"
              className="block text-[11px] font-medium"
              style={{ color: "var(--ink-muted)" }}
            >
              Max date delta (days)
            </label>
            <input
              id="matcher-date-delta"
              type="number"
              min={0}
              max={90}
              value={maxDateDelta}
              onChange={(e) => setMaxDateDelta(Number(e.target.value))}
              className="font-mono-num mt-1 w-24 rounded-md px-2.5 py-1.5 text-xs outline-none"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline-strong)",
                color: "var(--ink)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="matcher-dur-delta"
              className="block text-[11px] font-medium"
              style={{ color: "var(--ink-muted)" }}
            >
              Max duration delta (s)
            </label>
            <input
              id="matcher-dur-delta"
              type="number"
              min={0}
              max={60}
              step={0.5}
              value={maxDurationDelta}
              onChange={(e) => setMaxDurationDelta(Number(e.target.value))}
              className="font-mono-num mt-1 w-24 rounded-md px-2.5 py-1.5 text-xs outline-none"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline-strong)",
                color: "var(--ink)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="matcher-min-conf"
              className="block text-[11px] font-medium"
              style={{ color: "var(--ink-muted)" }}
            >
              Min confidence
            </label>
            <input
              id="matcher-min-conf"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              className="font-mono-num mt-1 w-24 rounded-md px-2.5 py-1.5 text-xs outline-none"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline-strong)",
                color: "var(--ink)",
              }}
            />
          </div>

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="button"
            disabled={matchLoading}
            onClick={() =>
              onRunMatcher({
                max_date_delta_days: maxDateDelta,
                max_duration_delta_sec: maxDurationDelta,
                min_confidence: minConfidence,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium text-white transition-opacity disabled:opacity-50"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${matchLoading ? "animate-spin" : ""}`} />
            <span>{matchLoading ? "Matching…" : "Run Matcher"}</span>
          </motion.button>
        </div>

        {matchData && (
          <div className="mt-5 space-y-3">
            <p className="font-mono-num text-xs" style={{ color: "var(--ink-muted)" }}>
              Unmatched videos scanned: <strong style={{ color: "var(--ink)" }}>{matchData.unmatched_videos_count}</strong> ·
              Suggestions found: <strong style={{ color: "var(--ink)" }}>{matchData.suggestions_count}</strong>
            </p>

            {matchData.suggestions.length === 0 ? (
              <p className="editorial-subcard p-4 text-xs" style={{ color: "var(--ink-muted)" }}>
                No cross-platform candidate pairs met the current thresholds.
              </p>
            ) : (
              <div className="space-y-3">
                {matchData.suggestions.map((sug) => (
                  <div
                    key={`${sug.source_video.video_id}-${sug.candidate_video.video_id}`}
                    className="editorial-subcard p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span style={{ color: "var(--ink-muted)" }}>Suggested content_id:</span>
                        <span
                          className="font-mono-num rounded px-2 py-0.5 font-semibold"
                          style={{
                            backgroundColor: "var(--surface)",
                            border: "1px solid var(--hairline-strong)",
                            color: "var(--accent)",
                          }}
                        >
                          {sug.suggested_content_id ?? "New shared ID"}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-black/10">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.round(sug.confidence * 100)}%`,
                              backgroundColor: "var(--accent)",
                            }}
                          />
                        </div>
                        <span className="font-mono-num text-xs font-semibold">
                          {(sug.confidence * 100).toFixed(0)}% conf
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div
                        className="rounded-md p-3 text-xs"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <PlatformBadge platform={sug.source_video.platform} compact />
                          <span className="font-mono-num text-[11px]" style={{ color: "var(--ink-faint)" }}>
                            Unmatched · {formatDateShort(sug.source_video.published_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 font-medium" style={{ color: "var(--ink)" }}>
                          {sug.source_video.title}
                        </p>
                        <p className="font-mono-num mt-1 text-[11px]" style={{ color: "var(--ink-faint)" }}>
                          {sug.source_video.video_id} ·{" "}
                          {sug.source_video.duration_sec !== null
                            ? `${sug.source_video.duration_sec}s`
                            : "—"}
                        </p>
                      </div>

                      <div
                        className="rounded-md p-3 text-xs"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <PlatformBadge platform={sug.candidate_video.platform} compact />
                          <span className="font-mono-num text-[11px]" style={{ color: "var(--ink-faint)" }}>
                            {sug.candidate_video.content_id ?? "Unmatched"} ·{" "}
                            {formatDateShort(sug.candidate_video.published_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 font-medium" style={{ color: "var(--ink)" }}>
                          {sug.candidate_video.title}
                        </p>
                        <p className="font-mono-num mt-1 text-[11px]" style={{ color: "var(--ink-faint)" }}>
                          {sug.candidate_video.video_id} ·{" "}
                          {sug.candidate_video.duration_sec !== null
                            ? `${sug.candidate_video.duration_sec}s`
                            : "—"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {sug.match_reasons.map((reason) => (
                        <span
                          key={reason}
                          className="font-mono-num rounded px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor: "var(--surface)",
                            border: "1px solid var(--hairline)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          {reason}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
