import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

import type { DatasetSummary, Platform } from "../api/types";
import { FilterBar } from "./FilterBar";
import { Sidebar, type NavItem } from "./Sidebar";
import { Topbar } from "./Topbar";

export interface AppShellProps {
  navItems: NavItem[];
  activeView: string;
  onSelectView: (id: string) => void;
  pageTitle: string;
  contextChip?: string;
  datasets: DatasetSummary[];
  datasetId: string;
  onDatasetChange: (datasetId: string) => void;
  onRequestDeleteDataset?: () => void;
  onOpenImport: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  platforms: Platform[];
  onTogglePlatform: (platform: Platform) => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  filtersDirty: boolean;
  onResetFilters: () => void;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function AppShell({
  navItems,
  activeView,
  onSelectView,
  pageTitle,
  contextChip,
  datasets,
  datasetId,
  onDatasetChange,
  onRequestDeleteDataset,
  onOpenImport,
  theme,
  onToggleTheme,
  platforms,
  onTogglePlatform,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  filtersDirty,
  onResetFilters,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }

    const drawerEl = drawerRef.current;
    const focusables = drawerEl
      ? Array.from(drawerEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      : [];
    focusables[0]?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (e.key === "Tab" && drawerEl) {
        const list = Array.from(drawerEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        if (list.length === 0) {
          return;
        }
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen]);

  return (
    <div className="flex min-h-screen w-full" style={{ backgroundColor: "var(--bg)" }}>
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>

      {/* Fixed desktop (232px) / tablet rail (64px) sidebar */}
      <div className="hidden md:sticky md:top-0 md:block md:h-screen md:shrink-0">
        <Sidebar
          items={navItems}
          activeId={activeView}
          onSelect={onSelectView}
          datasets={datasets}
          datasetId={datasetId}
          onDatasetChange={onDatasetChange}
          onRequestDeleteDataset={onRequestDeleteDataset}
          theme={theme}
          onToggleTheme={onToggleTheme}
        />
      </div>

      {/* Mobile slide-over drawer (<768px) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
        >
          <div
            className="fixed inset-0 bg-black/45"
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
          />
          <div
            ref={drawerRef}
            className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col overflow-y-auto"
            style={{
              backgroundColor: "var(--surface)",
              boxShadow: "var(--shadow-pop)",
            }}
          >
            <div
              className="flex h-[56px] shrink-0 items-center justify-between border-b px-4"
              style={{ borderColor: "var(--line)" }}
            >
              <span className="text-[14px] font-semibold" style={{ color: "var(--ink)" }}>
                Menu
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--r-sm)] cursor-pointer hover:bg-[var(--surface-2)]"
                style={{ color: "var(--ink)" }}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <Sidebar
                expanded
                items={navItems}
                activeId={activeView}
                onSelect={(id) => {
                  onSelectView(id);
                  setDrawerOpen(false);
                }}
                datasets={datasets}
                datasetId={datasetId}
                onDatasetChange={onDatasetChange}
                onRequestDeleteDataset={onRequestDeleteDataset}
                theme={theme}
                onToggleTheme={onToggleTheme}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          title={pageTitle}
          contextChip={contextChip}
          onOpenImport={onOpenImport}
          onOpenMenu={() => setDrawerOpen(true)}
        />

        <FilterBar
          platforms={platforms}
          onTogglePlatform={onTogglePlatform}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={onDateFromChange}
          onDateToChange={onDateToChange}
          dirty={filtersDirty}
          onReset={onResetFilters}
        />

        <main
          id="conteudo"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 sm:py-8 outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
