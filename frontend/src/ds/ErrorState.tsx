import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "./Button";
import { Card } from "./Card";

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Não foi possível carregar os dados",
  message,
  retryLabel = "Tentar de novo",
  onRetry,
}: ErrorStateProps) {
  return (
    <Card
      padded
      role="alert"
      style={{
        borderColor: "var(--err)",
        backgroundColor: "var(--err-soft)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle
            className="mt-0.5 h-5 w-5 shrink-0"
            style={{ color: "var(--err)" }}
            aria-hidden="true"
          />
          <div>
            <p className="text-[14px] font-semibold" style={{ color: "var(--err)" }}>
              {title}
            </p>
            <p className="mt-0.5 text-[13px] leading-[18px]" style={{ color: "var(--ink)" }}>
              {message}
            </p>
          </div>
        </div>
        {onRetry && (
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        )}
      </div>
    </Card>
  );
}
