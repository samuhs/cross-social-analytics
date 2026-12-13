import { useId } from "react";
import { Trash2 } from "lucide-react";

import type { DatasetSummary } from "../api/types";
import { StatusBadge } from "./StatusBadge";

export interface DatasetSwitcherProps {
  datasets: DatasetSummary[];
  value: string;
  onChange: (datasetId: string) => void;
  onRequestDelete?: () => void;
  compact?: boolean;
}

export function DatasetSwitcher({
  datasets,
  value,
  onChange,
  onRequestDelete,
  compact = false,
}: DatasetSwitcherProps) {
  const selectId = useId();
  const current = datasets.find((d) => d.dataset_id === value);
  const isDemo = current ? current.is_demo || current.dataset_id === "demo" : value === "demo";
  const canDelete = current !== undefined && !isDemo && Boolean(onRequestDelete);

  return (
    <div className="space-y-2">
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={selectId}
            className="ds-label"
            style={{ color: "var(--muted)" }}
          >
            Dataset
          </label>
          {isDemo && <StatusBadge variant="demo" label="DEMO" />}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <select
          id={selectId}
          aria-label="Select dataset"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[38px] w-full min-w-0 truncate rounded-[var(--r-sm)] px-2.5 text-[13px] font-medium"
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--line-strong)",
            color: "var(--ink)",
          }}
        >
          {datasets.length === 0 ? (
            <option value="demo">Synthetic Demo Dataset</option>
          ) : (
            datasets.map((ds) => {
              const vidCount = ds.unique_videos ?? ds.videos_row_count;
              const snapsSuffix =
                ds.snapshot_dates && ds.snapshot_dates.length > 1
                  ? ` · ${ds.snapshot_dates.length}d`
                  : "";
              return (
                <option key={ds.dataset_id} value={ds.dataset_id}>
                  {ds.name} ({vidCount}v{snapsSuffix})
                </option>
              );
            })
          )}
        </select>

        {canDelete && (
          <button
            type="button"
            aria-label="Delete selected dataset"
            title="Delete selected dataset"
            onClick={onRequestDelete}
            className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-[var(--r-sm)] transition-colors cursor-pointer hover:bg-[var(--err-soft)]"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line-strong)",
              color: "var(--err)",
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
