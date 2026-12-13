import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

import { Button } from "./Button";
import { Card } from "./Card";

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: EmptyStateProps) {
  return (
    <Card padded className="py-10 text-center">
      <div className="mx-auto flex max-w-md flex-col items-center">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-[var(--r-sm)]"
          style={{ backgroundColor: "var(--surface-2)", color: "var(--muted)" }}
          aria-hidden="true"
        >
          {icon ?? <Inbox className="h-5 w-5" />}
        </div>
        <h3 className="ds-h2 mt-3" style={{ color: "var(--ink)" }}>
          {title}
        </h3>
        <p className="mt-1.5 text-[14px] leading-[20px]" style={{ color: "var(--muted)" }}>
          {description}
        </p>
        {actionLabel && onAction && (
          <div className="mt-4">
            <Button variant="secondary" onClick={onAction}>
              {actionLabel}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
