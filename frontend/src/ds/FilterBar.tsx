import { RotateCcw } from "lucide-react";

import type { Platform } from "../api/types";
import { Button } from "./Button";
import { Segmented } from "./Segmented";

export interface FilterBarProps {
  platforms: Platform[];
  onTogglePlatform: (platform: Platform) => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  dirty: boolean;
  onReset: () => void;
}

export function FilterBar({
  platforms,
  onTogglePlatform,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  dirty,
  onReset,
}: FilterBarProps) {
  return (
    <div
      className="sticky top-[56px] z-20 border-b px-4 py-2.5 sm:px-6"
      style={{
        backgroundColor: "var(--bg)",
        borderColor: "var(--line)",
      }}
    >
      <div className="flex items-center justify-between gap-3 overflow-x-auto pb-0.5">
        <Segmented selected={platforms} onToggle={onTogglePlatform} />

        <div className="flex shrink-0 items-center gap-2">
          <input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => onDateFromChange(e.target.value)}
            className="font-mono-num min-h-[36px] rounded-[var(--r-sm)] px-2.5 text-[13px]"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line-strong)",
              color: "var(--ink)",
            }}
          />
          <span className="text-[13px]" style={{ color: "var(--muted)" }}>
            –
          </span>
          <input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => onDateToChange(e.target.value)}
            className="font-mono-num min-h-[36px] rounded-[var(--r-sm)] px-2.5 text-[13px]"
            style={{
              backgroundColor: "var(--surface)",
              border: "1px solid var(--line-strong)",
              color: "var(--ink)",
            }}
          />

          {dirty && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onReset}
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Reset
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
