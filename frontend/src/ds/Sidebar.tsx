import type { ComponentType } from "react";
import { Moon, Sun } from "lucide-react";

import type { DatasetSummary } from "../api/types";
import { DatasetSwitcher } from "./DatasetSwitcher";

export interface NavItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export interface SidebarProps {
  items: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  datasets: DatasetSummary[];
  datasetId: string;
  onDatasetChange: (datasetId: string) => void;
  onRequestDeleteDataset?: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  version?: string;
  /** When true, always render full expanded layout (used inside mobile drawer). */
  expanded?: boolean;
}

export function Sidebar({
  items,
  activeId,
  onSelect,
  datasets,
  datasetId,
  onDatasetChange,
  onRequestDeleteDataset,
  theme,
  onToggleTheme,
  version = "v0.2.2",
  expanded = false,
}: SidebarProps) {
  const widthClass = expanded ? "w-full" : "w-[64px] lg:w-[232px]";
  const labelVisibility = expanded ? "inline" : "hidden lg:inline";
  const switcherVisibility = expanded ? "block" : "hidden lg:block";

  return (
    <aside
      aria-label="Sidebar navigation"
      className={`flex h-full shrink-0 flex-col justify-between border-r ${widthClass}`}
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--line)",
      }}
    >
      <div className="flex flex-col gap-5 p-3 lg:p-4">
        <div className="flex items-center gap-2.5 px-1">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)] text-[13px] font-semibold tracking-tight"
            style={{
              backgroundColor: "var(--ink)",
              color: "var(--surface)",
            }}
          >
            CS
          </div>
          <div className={`min-w-0 ${labelVisibility}`}>
            <p className="truncate text-[14px] leading-[18px] font-semibold" style={{ color: "var(--ink)" }}>
              Cross-Social
            </p>
            <p className="truncate text-[13px] leading-[16px]" style={{ color: "var(--muted)" }}>
              Analytics
            </p>
          </div>
        </div>

        <div className={switcherVisibility}>
          <DatasetSwitcher
            datasets={datasets}
            value={datasetId}
            onChange={onDatasetChange}
            onRequestDelete={onRequestDeleteDataset}
          />
        </div>

        <nav aria-label="Dashboard views" className="flex flex-col gap-1">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                aria-label={item.label}
                title={item.label}
                onClick={() => onSelect(item.id)}
                className={`relative flex min-h-[40px] w-full items-center gap-2.5 rounded-[var(--r-sm)] px-2.5 text-[14px] font-medium transition-colors cursor-pointer ${
                  expanded ? "justify-start" : "justify-center lg:justify-start"
                }`}
                style={{
                  backgroundColor: isActive ? "var(--surface-2)" : "transparent",
                  color: isActive ? "var(--ink)" : "var(--muted)",
                }}
              >
                {isActive && (
                  <span
                    className="absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-full"
                    style={{ backgroundColor: "var(--accent)" }}
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className="h-4 w-4 shrink-0"
                />
                <span className={`truncate ${labelVisibility}`}>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div
        className={`flex items-center border-t p-3 lg:px-4 ${
          expanded ? "justify-between" : "justify-center lg:justify-between"
        }`}
        style={{ borderColor: "var(--line)" }}
      >
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle color theme"
          title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
          className="inline-flex min-h-[36px] items-center gap-2 rounded-[var(--r-sm)] px-2.5 text-[13px] font-medium transition-colors cursor-pointer hover:bg-[var(--surface-2)]"
          style={{ color: "var(--ink)" }}
        >
          {theme === "light" ? (
            <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className={labelVisibility}>{theme === "light" ? "Dark" : "Light"}</span>
        </button>
        <span
          className={`font-mono-num text-[13px] ${labelVisibility}`}
          style={{ color: "var(--muted)" }}
        >
          {version}
        </span>
      </div>
    </aside>
  );
}
