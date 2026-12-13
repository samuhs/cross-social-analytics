import type { ReactNode } from "react";

import { Card } from "./Card";

export interface KpiCardProps {
  label: string;
  value: string;
  sublabel?: string;
  badge?: ReactNode;
  delta?: ReactNode;
}

export function KpiCard({ label, value, sublabel, badge, delta }: KpiCardProps) {
  return (
    <Card interactive padded className="flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <span className="ds-label" style={{ color: "var(--muted)" }}>
            {label}
          </span>
          {badge}
        </div>
        <div className="ds-kpi mt-2" style={{ color: "var(--ink)" }}>
          {value}
        </div>
        {sublabel && (
          <p className="mt-1.5 text-[13px] leading-[18px]" style={{ color: "var(--muted)" }}>
            {sublabel}
          </p>
        )}
      </div>
      {delta}
    </Card>
  );
}
