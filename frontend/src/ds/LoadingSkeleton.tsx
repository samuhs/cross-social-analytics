import { Card } from "./Card";

export type LoadingSkeletonVariant = "kpi" | "table" | "chart" | "overview";

export interface LoadingSkeletonProps {
  variant?: LoadingSkeletonVariant;
  count?: number;
}

function PulseBar({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-[var(--r-sm)] ${className}`.trim()}
      style={{ backgroundColor: "var(--surface-2)" }}
    />
  );
}

export function LoadingSkeleton({ variant = "kpi", count = 6 }: LoadingSkeletonProps) {
  if (variant === "kpi") {
    return (
      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        aria-busy="true"
        aria-label="Loading metrics"
      >
        {Array.from({ length: count }).map((_, idx) => (
          <Card key={idx} padded className="space-y-3">
            <PulseBar className="h-3.5 w-24" />
            <PulseBar className="h-8 w-28" />
            <PulseBar className="h-3 w-32" />
            <div className="border-t pt-2.5" style={{ borderColor: "var(--line)" }}>
              <PulseBar className="h-3 w-full" />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  if (variant === "table") {
    return (
      <Card padded className="space-y-3" aria-busy="true" aria-label="Loading table">
        <PulseBar className="h-5 w-44" />
        <div className="space-y-2 pt-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <PulseBar key={idx} className="h-9 w-full" />
          ))}
        </div>
      </Card>
    );
  }

  if (variant === "chart") {
    return (
      <Card padded className="space-y-4" aria-busy="true" aria-label="Loading chart">
        <PulseBar className="h-5 w-52" />
        <PulseBar className="h-44 w-full" />
      </Card>
    );
  }

  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading overview">
      <LoadingSkeleton variant="kpi" count={6} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LoadingSkeleton variant="table" />
        </div>
        <LoadingSkeleton variant="chart" />
      </div>
      <LoadingSkeleton variant="table" />
    </div>
  );
}
