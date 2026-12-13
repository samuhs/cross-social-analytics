import type { ReactNode } from "react";

import { Card } from "./Card";

export interface ChartCardProps {
  title: string;
  subtitle?: string;
  legend?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function ChartCard({
  title,
  subtitle,
  legend,
  action,
  children,
  footer,
}: ChartCardProps) {
  return (
    <Card>
      <Card.Header>
        <div className="min-w-0">
          <h3 className="ds-h2" style={{ color: "var(--ink)" }}>
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-[13px] leading-[18px]" style={{ color: "var(--muted)" }}>
              {subtitle}
            </p>
          )}
        </div>
        {(legend || action) && (
          <div className="flex flex-wrap items-center gap-3">
            {legend}
            {action}
          </div>
        )}
      </Card.Header>
      <Card.Body>{children}</Card.Body>
      {footer && <Card.Footer>{footer}</Card.Footer>}
    </Card>
  );
}
