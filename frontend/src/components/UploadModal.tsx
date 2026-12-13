import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, Download, Upload, X } from "lucide-react";

import { apiClient, ApiError } from "../api/client";
import type { UploadResponse } from "../api/types";

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (result: UploadResponse) => void;
}

export function UploadModal({ open, onClose, onUploaded }: UploadModalProps) {
  const [name, setName] = useState("");
  const [videosFile, setVideosFile] = useState<File | null>(null);
  const [pagesFile, setPagesFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!videosFile && !pagesFile) {
      setError("Select at least one CSV file (videos.csv and/or pages.csv).");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const uploaded = await apiClient.uploadDataset({
        videosCsv: videosFile,
        pagesCsv: pagesFile,
        name: name || undefined,
      });
      setResult(uploaded);
      onUploaded(uploaded);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Upload failed. Check that the backend API is reachable.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetAndClose() {
    setError(null);
    setResult(null);
    setName("");
    setVideosFile(null);
    setPagesFile(null);
    onClose();
  }

  const nonZeroNullRates = result
    ? Object.entries(result.null_rates).flatMap(([table, cols]) =>
        Object.entries(cols)
          .filter(([, rate]) => rate > 0)
          .map(([col, rate]) => ({ table, col, rate })),
      )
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
          aria-labelledby="upload-modal-title"
          onClick={handleResetAndClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="editorial-card max-h-[90vh] w-full max-w-xl overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="upload-modal-title"
                  className="text-base font-semibold tracking-tight"
                  style={{ color: "var(--ink)" }}
                >
                  Upload Creator CSVs
                </h2>
                <p className="mt-1 text-xs" style={{ color: "var(--ink-muted)" }}>
                  Empty cells are preserved as null (never coerced to 0). Retention above 100% is
                  accepted.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="rounded-md p-1.5 transition-colors hover:opacity-80"
                style={{ color: "var(--ink-muted)" }}
                aria-label="Close upload dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="editorial-subcard mt-4 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
              <span className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                Need clean headers? Download templates:
              </span>
              <div className="flex items-center gap-2">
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

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="dataset-name-input"
                  className="block text-xs font-medium"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Dataset name (optional)
                </label>
                <input
                  id="dataset-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Q2 Cross-Platform Export"
                  className="mt-1 w-full rounded-md px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: "var(--surface)",
                    border: "1px solid var(--hairline-strong)",
                    color: "var(--ink)",
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="videos-csv-input"
                    className="block text-xs font-medium"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    videos.csv
                  </label>
                  <input
                    id="videos-csv-input"
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => setVideosFile(e.target.files?.[0] ?? null)}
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
                    htmlFor="pages-csv-input"
                    className="block text-xs font-medium"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    pages.csv
                  </label>
                  <input
                    id="pages-csv-input"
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
              </div>

              {error && (
                <div
                  className="flex items-start gap-2 rounded-md px-3 py-2 text-xs"
                  style={{
                    backgroundColor: "var(--crimson-soft)",
                    color: "var(--crimson)",
                  }}
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {result && (
                <div className="space-y-3">
                  <div
                    className="flex items-start gap-2 rounded-md px-3 py-2.5 text-xs"
                    style={{
                      backgroundColor: "var(--emerald-soft)",
                      color: "var(--emerald)",
                    }}
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="tabular-nums">
                      <p className="font-semibold">
                        Loaded &ldquo;{result.name}&rdquo; ({result.dataset_id})
                      </p>
                      <p className="mt-0.5">
                        Parsed {result.videos_row_count} video rows and {result.pages_row_count}{" "}
                        page snapshots.
                      </p>
                    </div>
                  </div>

                  {result.validation_errors.length > 0 && (
                    <div
                      className="rounded-md p-3 text-xs"
                      style={{
                        backgroundColor: "var(--amber-soft)",
                        color: "var(--amber)",
                      }}
                    >
                      <p className="font-semibold">
                        Schema validation warnings ({result.validation_errors.length} skipped rows)
                      </p>
                      <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto font-mono-num">
                        {result.validation_errors.map((err, idx) => (
                          <li key={`${err.file}-${err.row}-${err.column}-${idx}`}>
                            [{err.file} row {err.row ?? "?"} / {err.column ?? "row"}] {err.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {nonZeroNullRates.length > 0 && (
                    <div className="editorial-subcard p-3 text-xs">
                      <p className="font-medium" style={{ color: "var(--ink)" }}>
                        Preserved structural null rates
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {nonZeroNullRates.slice(0, 12).map((item) => (
                          <span
                            key={`${item.table}-${item.col}`}
                            className="font-mono-num rounded px-2 py-0.5 text-[11px]"
                            style={{
                              backgroundColor: "var(--surface)",
                              border: "1px solid var(--hairline)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            {item.table}.{item.col}: {(item.rate * 100).toFixed(0)}%
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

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
                  {result ? "Done" : "Cancel"}
                </button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium text-white transition-opacity disabled:opacity-50"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{submitting ? "Uploading…" : "Upload & Analyze"}</span>
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
