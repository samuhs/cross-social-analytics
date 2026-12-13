import { useState, type DragEvent, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";

import { apiClient, ApiError } from "../api/client";
import type {
  DatasetSummary,
  ImportCommitResponse,
  ImportPreviewResponse,
} from "../api/types";
import {
  CANONICAL_VIDEO_FIELD_OPTIONS,
  EMPTY_IMPORT_GUARD_MESSAGE,
  formatDateShort,
  formatInt,
  NULL_DISPLAY,
  SAMPLE_PREVIEW_COLUMNS,
} from "../lib/format";

interface UploadModalProps {
  open: boolean;
  datasets?: DatasetSummary[];
  onClose: () => void;
  onCommitted: (result: ImportCommitResponse) => void;
}

type ImportStep = 1 | 2 | 3;

function formatSampleCell(column: string, raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") {
    return NULL_DISPLAY;
  }
  if (column === "published_at" || column === "collected_at") {
    return formatDateShort(String(raw));
  }
  if (column === "retention_3s_pct" && typeof raw === "number") {
    return `${raw.toFixed(1)}%`;
  }
  if (column === "duration_sec" && typeof raw === "number") {
    return `${raw}s`;
  }
  if (typeof raw === "number") {
    return formatInt(raw);
  }
  return String(raw);
}

function buildEffectiveMappingPayload(
  sourceColumns: string[],
  mappingState: Record<string, string>,
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const col of sourceColumns) {
    const mapped = mappingState[col];
    if (mapped && mapped !== "ignore") {
      payload[col] = mapped;
    }
  }
  return payload;
}

export function UploadModal({
  open,
  datasets = [],
  onClose,
  onCommitted,
}: UploadModalProps) {
  const [step, setStep] = useState<ImportStep>(1);
  const [targetMode, setTargetMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [targetDatasetId, setTargetDatasetId] = useState("");
  const [defaultCollectedAt, setDefaultCollectedAt] = useState("");
  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [pagesFile, setPagesFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [mappingState, setMappingState] = useState<Record<string, string>>({});
  const [mappingDirty, setMappingDirty] = useState(false);

  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [remapping, setRemapping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const appendableDatasets = datasets.filter((d) => !d.is_demo);

  function initializeMappingFromPreview(res: ImportPreviewResponse): Record<string, string> {
    const next: Record<string, string> = {};
    for (const col of res.source_columns) {
      next[col] = res.inferred_mapping[col] ?? "ignore";
    }
    return next;
  }

  async function handleRunPreview(e: FormEvent) {
    e.preventDefault();
    if (!primaryFile) {
      setError("Select a .csv or .json file to preview and map.");
      return;
    }
    if (targetMode === "existing" && !targetDatasetId) {
      setError("Choose an existing saved dataset to append snapshots into.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.previewImport({
        file: primaryFile,
        pagesFile,
        defaultCollectedAt: defaultCollectedAt || undefined,
        datasetId: targetMode === "existing" ? targetDatasetId : undefined,
      });
      setPreview(res);
      setMappingState(initializeMappingFromPreview(res));
      setMappingDirty(false);
      setStep(2);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Preview failed. Check that the backend API is reachable.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMappingChange(sourceCol: string, nextCanonical: string) {
    if (!primaryFile || !preview) {
      return;
    }
    const nextState = { ...mappingState, [sourceCol]: nextCanonical };
    setMappingState(nextState);
    setMappingDirty(true);
    setRemapping(true);
    setError(null);

    const payloadMapping = buildEffectiveMappingPayload(preview.source_columns, nextState);
    try {
      const updated = await apiClient.previewImport({
        file: primaryFile,
        pagesFile,
        columnMapping: payloadMapping,
        defaultCollectedAt: defaultCollectedAt || undefined,
        datasetId: targetMode === "existing" ? targetDatasetId : undefined,
      });
      setPreview(updated);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Failed to re-run preview with updated mapping.");
      }
    } finally {
      setRemapping(false);
    }
  }

  async function handleCommit() {
    if (!primaryFile || !preview) {
      return;
    }
    setBusy(true);
    setError(null);

    const payloadMapping = mappingDirty
      ? buildEffectiveMappingPayload(preview.source_columns, mappingState)
      : undefined;

    try {
      const committed = await apiClient.commitImport({
        file: primaryFile,
        pagesFile,
        columnMapping: payloadMapping,
        defaultCollectedAt: defaultCollectedAt || undefined,
        datasetId: targetMode === "existing" ? targetDatasetId : undefined,
        name: targetMode === "new" ? name || undefined : undefined,
      });
      setCommitResult(committed);
      setStep(3);
      onCommitted(committed);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          const detailSuffix =
            err.detail && err.detail !== EMPTY_IMPORT_GUARD_MESSAGE ? ` (${err.detail})` : "";
          setError(`${EMPTY_IMPORT_GUARD_MESSAGE}${detailSuffix}`);
        } else {
          setError(err.detail);
        }
      } else {
        setError("Import commit failed. Check that the backend API is reachable.");
      }
    } finally {
      setBusy(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setPrimaryFile(dropped);
      setError(null);
    }
  }

  function handleResetAndClose() {
    setStep(1);
    setTargetMode("new");
    setName("");
    setTargetDatasetId("");
    setDefaultCollectedAt("");
    setPrimaryFile(null);
    setPagesFile(null);
    setDragActive(false);
    setPreview(null);
    setMappingState({});
    setMappingDirty(false);
    setCommitResult(null);
    setBusy(false);
    setRemapping(false);
    setError(null);
    onClose();
  }

  const isEmptyPreview =
    preview !== null &&
    (preview.total_rows === 0 || (preview.valid_rows === 0 && preview.pages_valid_rows === 0));

  const nonZeroNullCounts = preview
    ? Object.entries(preview.null_counts).filter(([, count]) => count > 0)
    : [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-modal-title"
          onClick={handleResetAndClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="editorial-card max-h-[92vh] w-full max-w-3xl overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="import-modal-title"
                  className="text-base font-semibold tracking-tight"
                  style={{ color: "var(--ink)" }}
                >
                  Import &amp; Map Creator Data
                </h2>
                <p className="mt-1 text-xs" style={{ color: "var(--ink-muted)" }}>
                  Import CSV or weekly JSON exports with PT/EN alias detection. Structural nulls
                  stay null (—) and replay retention &gt; 100% is preserved.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="rounded-md p-1.5 transition-colors hover:opacity-80"
                style={{ color: "var(--ink-muted)" }}
                aria-label="Close import dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol
              aria-label="Import steps"
              className="mt-4 grid grid-cols-3 gap-2 text-xs"
            >
              {[
                { id: 1 as ImportStep, label: "1. Select File" },
                { id: 2 as ImportStep, label: "2. Map & Preview" },
                { id: 3 as ImportStep, label: "3. Imported" },
              ].map((item) => {
                const active = step === item.id;
                const completed = step > item.id;
                return (
                  <li
                    key={item.id}
                    className="flex items-center gap-2 rounded-md px-3 py-2 font-medium"
                    style={{
                      backgroundColor: active
                        ? "var(--accent-soft)"
                        : completed
                          ? "var(--emerald-soft)"
                          : "var(--surface-subtle)",
                      border: `1px solid ${active ? "var(--accent)" : "var(--hairline)"}`,
                      color: active
                        ? "var(--accent)"
                        : completed
                          ? "var(--emerald)"
                          : "var(--ink-muted)",
                    }}
                  >
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ol>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md px-3 py-2.5 text-xs"
                style={{
                  backgroundColor: "var(--crimson-soft)",
                  color: "var(--crimson)",
                }}
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {step === 1 && (
              <form onSubmit={(e) => void handleRunPreview(e)} className="mt-4 space-y-4">
                <div className="editorial-subcard flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                    Need clean CSV headers? Download templates:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={apiClient.getTemplateUrl("videos")}
                      download="videos_template.csv"
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-80"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--hairline-strong)",
                        color: "var(--ink)",
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      videos_template.csv
                    </a>
                    <a
                      href={apiClient.getTemplateUrl("pages")}
                      download="pages_template.csv"
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-80"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--hairline-strong)",
                        color: "var(--ink)",
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      pages_template.csv
                    </a>
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className="rounded-lg p-4 text-center transition-colors"
                  style={{
                    backgroundColor: dragActive ? "var(--accent-soft)" : "var(--surface-subtle)",
                    border: `1px dashed ${dragActive ? "var(--accent)" : "var(--hairline-strong)"}`,
                  }}
                >
                  <FileSpreadsheet
                    className="mx-auto h-6 w-6"
                    style={{ color: "var(--accent)" }}
                  />
                  <label
                    htmlFor="import-primary-file"
                    className="mt-2 block text-xs font-semibold"
                    style={{ color: "var(--ink)" }}
                  >
                    Primary file (.csv or .json)
                  </label>
                  <p className="mt-0.5 text-[11px]" style={{ color: "var(--ink-muted)" }}>
                    Drop a raw platform CSV or weekly multi-platform JSON export here, or browse
                  </p>
                  <input
                    id="import-primary-file"
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={(e) => {
                      setPrimaryFile(e.target.files?.[0] ?? null);
                      setError(null);
                    }}
                    className="mt-3 block w-full rounded-md px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: "var(--surface)",
                      border: "1px solid var(--hairline-strong)",
                      color: "var(--ink)",
                    }}
                  />
                  {primaryFile && (
                    <p
                      className="font-mono-num mt-1.5 text-[11px]"
                      style={{ color: "var(--accent)" }}
                    >
                      Selected: {primaryFile.name} ({Math.max(1, Math.round(primaryFile.size / 1024))} KB)
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="import-pages-file"
                      className="block text-xs font-medium"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Optional pages_file (.csv)
                    </label>
                    <input
                      id="import-pages-file"
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => setPagesFile(e.target.files?.[0] ?? null)}
                      className="mt-1 block w-full rounded-md px-2.5 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--hairline-strong)",
                        color: "var(--ink)",
                      }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="import-default-collected-at"
                      className="block text-xs font-medium"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Default collected_at (optional)
                    </label>
                    <input
                      id="import-default-collected-at"
                      type="text"
                      value={defaultCollectedAt}
                      onChange={(e) => setDefaultCollectedAt(e.target.value)}
                      placeholder="e.g. 2026-12-10T18:00:00Z"
                      className="font-mono-num mt-1 w-full rounded-md px-3 py-1.5 text-xs outline-none"
                      style={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--hairline-strong)",
                        color: "var(--ink)",
                      }}
                    />
                  </div>
                </div>

                <div className="editorial-subcard space-y-3 p-3.5">
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Import target">
                    <button
                      type="button"
                      onClick={() => setTargetMode("new")}
                      className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor:
                          targetMode === "new" ? "var(--surface)" : "transparent",
                        border: `1px solid ${targetMode === "new" ? "var(--accent)" : "var(--hairline)"}`,
                        color: targetMode === "new" ? "var(--ink)" : "var(--ink-muted)",
                      }}
                    >
                      Create new dataset
                    </button>
                    <button
                      type="button"
                      disabled={appendableDatasets.length === 0}
                      onClick={() => {
                        setTargetMode("existing");
                        if (!targetDatasetId && appendableDatasets[0]) {
                          setTargetDatasetId(appendableDatasets[0].dataset_id);
                        }
                      }}
                      className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-45"
                      style={{
                        backgroundColor:
                          targetMode === "existing" ? "var(--surface)" : "transparent",
                        border: `1px solid ${targetMode === "existing" ? "var(--accent)" : "var(--hairline)"}`,
                        color: targetMode === "existing" ? "var(--ink)" : "var(--ink-muted)",
                      }}
                    >
                      Append to existing dataset ({appendableDatasets.length})
                    </button>
                  </div>

                  {targetMode === "new" ? (
                    <div>
                      <label
                        htmlFor="dataset-name-input"
                        className="block text-xs font-medium"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        New dataset name (optional)
                      </label>
                      <input
                        id="dataset-name-input"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Weekly Cross-Platform Snapshot"
                        className="mt-1 w-full rounded-md px-3 py-2 text-xs outline-none"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline-strong)",
                          color: "var(--ink)",
                        }}
                      />
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="existing-dataset-select"
                        className="block text-xs font-medium"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Append snapshots into dataset
                      </label>
                      <select
                        id="existing-dataset-select"
                        value={targetDatasetId}
                        onChange={(e) => setTargetDatasetId(e.target.value)}
                        className="mt-1 w-full rounded-md px-3 py-2 text-xs outline-none"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--hairline-strong)",
                          color: "var(--ink)",
                        }}
                      >
                        {appendableDatasets.map((ds) => (
                          <option key={ds.dataset_id} value={ds.dataset_id}>
                            {ds.name} ({ds.unique_videos ?? ds.videos_row_count}v · {ds.dataset_id})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="rounded-md px-3.5 py-2 text-xs font-medium transition-opacity hover:opacity-80"
                    style={{
                      border: "1px solid var(--hairline-strong)",
                      color: "var(--ink)",
                    }}
                  >
                    Cancel
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium text-white transition-opacity disabled:opacity-50"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <span>{busy ? "Analyzing…" : "Preview & Map"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </motion.button>
                </div>
              </form>
            )}

            {step === 2 && preview && (
              <div className="mt-4 space-y-4">
                <div className="editorial-subcard flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs tabular-nums">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded px-2 py-0.5 text-[11px] font-semibold uppercase"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {preview.detected_format}
                    </span>
                    <span style={{ color: "var(--ink)" }}>
                      <strong>{preview.valid_rows}</strong> / {preview.total_rows} valid video rows
                    </span>
                    {preview.pages_total_rows > 0 && (
                      <span style={{ color: "var(--ink-muted)" }}>
                        · {preview.pages_valid_rows} / {preview.pages_total_rows} page rows
                      </span>
                    )}
                  </div>
                  {remapping && (
                    <span
                      className="inline-flex items-center gap-1 text-[11px]"
                      style={{ color: "var(--accent)" }}
                    >
                      <RefreshCw className="h-3 w-3 animate-spin" />
                      Re-validating…
                    </span>
                  )}
                </div>

                {isEmptyPreview && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md px-3.5 py-3 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--crimson-soft)",
                      color: "var(--crimson)",
                    }}
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{EMPTY_IMPORT_GUARD_MESSAGE}</span>
                  </div>
                )}

                {preview.source_columns.length > 0 && (
                  <div className="editorial-card overflow-hidden">
                    <div
                      className="flex items-center justify-between border-b px-3.5 py-2.5"
                      style={{ borderColor: "var(--hairline)" }}
                    >
                      <h3 className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                        Column Mapping ({preview.source_columns.length} detected)
                      </h3>
                      <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
                        Editing any field re-runs preview automatically
                      </span>
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr
                            className="border-b text-[11px]"
                            style={{
                              borderColor: "var(--hairline)",
                              backgroundColor: "var(--surface-subtle)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            <th className="px-3.5 py-2 font-medium">Source column</th>
                            <th className="px-3.5 py-2 font-medium">Target contract field</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.source_columns.map((col) => (
                            <tr
                              key={col}
                              className="border-b last:border-b-0"
                              style={{ borderColor: "var(--hairline)" }}
                            >
                              <td
                                className="font-mono-num px-3.5 py-2"
                                style={{ color: "var(--ink)" }}
                              >
                                {col}
                              </td>
                              <td className="px-3.5 py-1.5">
                                <select
                                  aria-label={`Map column ${col}`}
                                  value={mappingState[col] ?? "ignore"}
                                  onChange={(e) => void handleMappingChange(col, e.target.value)}
                                  disabled={remapping}
                                  className="font-mono-num w-full max-w-xs rounded px-2 py-1 text-xs outline-none"
                                  style={{
                                    backgroundColor: "var(--surface)",
                                    border: "1px solid var(--hairline-strong)",
                                    color:
                                      (mappingState[col] ?? "ignore") === "ignore"
                                        ? "var(--ink-faint)"
                                        : "var(--ink)",
                                  }}
                                >
                                  {CANONICAL_VIDEO_FIELD_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {preview.sample_rows.length > 0 && (
                  <div className="editorial-card overflow-hidden">
                    <div
                      className="border-b px-3.5 py-2.5"
                      style={{ borderColor: "var(--hairline)" }}
                    >
                      <h3 className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                        Normalized Sample Rows (showing {preview.sample_rows.length})
                      </h3>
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
                            {SAMPLE_PREVIEW_COLUMNS.map((col) => (
                              <th key={col} className="whitespace-nowrap px-3 py-2 font-medium">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.sample_rows.map((row, idx) => (
                            <tr
                              key={`sample-${idx}`}
                              className="border-b last:border-b-0"
                              style={{ borderColor: "var(--hairline)" }}
                            >
                              {SAMPLE_PREVIEW_COLUMNS.map((col) => (
                                <td
                                  key={col}
                                  className="max-w-[180px] truncate whitespace-nowrap px-3 py-2 font-mono-num"
                                  style={{
                                    color:
                                      row[col] === null || row[col] === undefined
                                        ? "var(--ink-faint)"
                                        : "var(--ink)",
                                  }}
                                >
                                  {formatSampleCell(col, row[col])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {nonZeroNullCounts.length > 0 && (
                  <div className="editorial-subcard p-3 text-xs">
                    <p className="font-medium" style={{ color: "var(--ink)" }}>
                      Preserved structural nulls (never coerced to 0)
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {nonZeroNullCounts.slice(0, 14).map(([col, count]) => (
                        <span
                          key={col}
                          className="font-mono-num rounded px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor: "var(--surface)",
                            border: "1px solid var(--hairline)",
                            color: "var(--ink-muted)",
                          }}
                        >
                          {col}: {count} null
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {preview.warnings.length > 0 && (
                  <div
                    className="rounded-md p-3 text-xs"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      color: "var(--amber)",
                    }}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Normalization warnings ({preview.warnings.length})</span>
                    </div>
                    <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto font-mono-num text-[11px]">
                      {preview.warnings.map((w, idx) => (
                        <li key={`warn-${w.row}-${w.column}-${idx}`}>
                          [{w.row !== null ? `row ${w.row}` : "file"} / {w.column ?? "general"}]{" "}
                          {w.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {preview.errors.length > 0 && (
                  <div
                    className="rounded-md p-3 text-xs"
                    style={{
                      backgroundColor: "var(--crimson-soft)",
                      color: "var(--crimson)",
                    }}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertCircle className="h-3.5 w-3.5" />
                      <span>Validation errors ({preview.errors.length} rows skipped)</span>
                    </div>
                    <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto font-mono-num text-[11px]">
                      {preview.errors.map((errItem, idx) => (
                        <li key={`err-${errItem.row}-${errItem.column}-${idx}`}>
                          [{errItem.file} row {errItem.row ?? "?"} / {errItem.column ?? "row"}]{" "}
                          {errItem.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-3.5 py-2 text-xs font-medium transition-opacity hover:opacity-80"
                    style={{
                      border: "1px solid var(--hairline-strong)",
                      color: "var(--ink)",
                    }}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    disabled={busy || remapping || isEmptyPreview}
                    onClick={() => void handleCommit()}
                    className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium text-white transition-opacity disabled:opacity-45"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{busy ? "Committing…" : "Commit Import"}</span>
                  </motion.button>
                </div>
              </div>
            )}

            {step === 3 && commitResult && (
              <div className="mt-4 space-y-4">
                <div
                  className="flex items-start gap-2.5 rounded-md px-4 py-3 text-xs"
                  style={{
                    backgroundColor: "var(--emerald-soft)",
                    color: "var(--emerald)",
                  }}
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="tabular-nums">
                    <p className="font-semibold">
                      Imported into &ldquo;{commitResult.name}&rdquo; ({commitResult.dataset_id})
                    </p>
                    <p className="mt-0.5">
                      Persisted to SQLite and automatically selected in the dashboard.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    { label: "Raw rows", value: commitResult.raw_rows_processed },
                    { label: "Snapshots upserted", value: commitResult.snapshots_upserted },
                    { label: "Unique videos", value: commitResult.unique_videos },
                    { label: "Overlap updated", value: commitResult.overlap_videos_updated },
                    { label: "Pages upserted", value: commitResult.pages_upserted },
                  ].map((stat) => (
                    <div key={stat.label} className="editorial-subcard p-3 tabular-nums">
                      <p className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                        {stat.label}
                      </p>
                      <p
                        className="font-mono-num mt-1 text-base font-semibold"
                        style={{ color: "var(--ink)" }}
                      >
                        {formatInt(stat.value)}
                      </p>
                    </div>
                  ))}
                </div>

                {commitResult.warnings.length > 0 && (
                  <div
                    className="rounded-md p-3 text-xs"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      color: "var(--amber)",
                    }}
                  >
                    <p className="font-semibold">
                      Warnings preserved ({commitResult.warnings.length})
                    </p>
                    <ul className="mt-1 max-h-28 space-y-1 overflow-y-auto font-mono-num text-[11px]">
                      {commitResult.warnings.slice(0, 8).map((w, idx) => (
                        <li key={`cw-${idx}`}>
                          [{w.row !== null ? `row ${w.row}` : "file"} / {w.column ?? "general"}]{" "}
                          {w.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {commitResult.errors.length > 0 && (
                  <div
                    className="rounded-md p-3 text-xs"
                    style={{
                      backgroundColor: "var(--crimson-soft)",
                      color: "var(--crimson)",
                    }}
                  >
                    <p className="font-semibold">
                      Skipped rows ({commitResult.errors.length})
                    </p>
                    <ul className="mt-1 max-h-28 space-y-1 overflow-y-auto font-mono-num text-[11px]">
                      {commitResult.errors.slice(0, 8).map((errItem, idx) => (
                        <li key={`ce-${idx}`}>
                          [{errItem.file} row {errItem.row ?? "?"} / {errItem.column ?? "row"}]{" "}
                          {errItem.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex items-center justify-end pt-2">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={handleResetAndClose}
                    className="rounded-md px-4 py-2 text-xs font-medium text-white"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    Done — View Dataset
                  </motion.button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
