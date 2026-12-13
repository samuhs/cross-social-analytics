import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Info,
  ShieldCheck,
} from "lucide-react";

export type StatusVariant =
  | "maturing"
  | "insufficient"
  | "ok"
  | "warn"
  | "err"
  | "demo"
  | "human-confirm";

export interface StatusBadgeProps {
  variant: StatusVariant;
  label?: string;
  title?: string;
}

const VARIANT_CONFIG: Record<
  StatusVariant,
  {
    bg: string;
    fg: string;
    defaultLabel: string;
    Icon: typeof Clock;
  }
> = {
  maturing: {
    bg: "var(--warn-soft)",
    fg: "var(--warn)",
    defaultLabel: "Maturing (<48h)",
    Icon: Clock,
  },
  insufficient: {
    bg: "var(--surface-2)",
    fg: "var(--muted)",
    defaultLabel: "Insufficient data (n < 5)",
    Icon: Info,
  },
  ok: {
    bg: "var(--ok-soft)",
    fg: "var(--ok)",
    defaultLabel: "OK",
    Icon: CheckCircle2,
  },
  warn: {
    bg: "var(--warn-soft)",
    fg: "var(--warn)",
    defaultLabel: "Warning",
    Icon: AlertTriangle,
  },
  err: {
    bg: "var(--err-soft)",
    fg: "var(--err)",
    defaultLabel: "Error",
    Icon: AlertCircle,
  },
  demo: {
    bg: "var(--accent-soft)",
    fg: "var(--accent)",
    defaultLabel: "Demo",
    Icon: FlaskConical,
  },
  "human-confirm": {
    bg: "var(--warn-soft)",
    fg: "var(--warn)",
    defaultLabel: "Requires human confirmation — never auto-merged",
    Icon: ShieldCheck,
  },
};

export function StatusBadge({ variant, label, title }: StatusBadgeProps) {
  const { bg, fg, defaultLabel, Icon } = VARIANT_CONFIG[variant];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] px-2 py-0.5 text-[13px] leading-[18px] font-medium tabular-nums"
      style={{
        backgroundColor: bg,
        color: fg,
      }}
      title={title}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? defaultLabel}</span>
    </span>
  );
}
