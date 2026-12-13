import { Menu, Upload } from "lucide-react";

import { Button } from "./Button";

export interface TopbarProps {
  title: string;
  contextChip?: string;
  onOpenImport: () => void;
  onOpenMenu: () => void;
}

export function Topbar({
  title,
  contextChip,
  onOpenImport,
  onOpenMenu,
}: TopbarProps) {
  return (
    <header
      className="sticky top-0 z-30 flex h-[56px] shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--line)",
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[var(--r-sm)] md:hidden cursor-pointer hover:bg-[var(--surface-2)]"
          style={{ color: "var(--ink)" }}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <h1 className="truncate text-[16px] leading-[22px] font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
          {title}
        </h1>

        {contextChip && (
          <span
            className="font-mono-num hidden truncate rounded-[var(--r-sm)] px-2.5 py-1 text-[13px] leading-[16px] sm:inline-flex"
            style={{
              backgroundColor: "var(--surface-2)",
              color: "var(--muted)",
            }}
          >
            {contextChip}
          </span>
        )}
      </div>

      <Button
        variant="primary"
        onClick={onOpenImport}
        icon={<Upload className="h-4 w-4 shrink-0" aria-hidden="true" />}
      >
        Import Data
      </Button>
    </header>
  );
}
