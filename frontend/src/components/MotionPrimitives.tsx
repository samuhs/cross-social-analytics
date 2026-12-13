import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clock } from "lucide-react";

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function PanelTransition({
  panelKey,
  children,
}: {
  panelKey: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      key={panelKey}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.div>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  badge,
}: {
  label: string;
  value: string;
  sublabel?: string;
  badge?: ReactNode;
}) {
  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.15, ease: EASE_OUT_EXPO }}
      className="editorial-card flex flex-col justify-between p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className="text-[11px] font-medium uppercase tracking-wider"
          style={{ color: "var(--ink-muted)" }}
        >
          {label}
        </span>
        {badge}
      </div>
      <div className="mt-2.5 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={value}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            className="font-mono-num text-2xl font-semibold tracking-tight"
            style={{ color: "var(--ink)" }}
          >
            {value}
          </motion.div>
        </AnimatePresence>
      </div>
      {sublabel && (
        <p className="mt-1.5 text-xs leading-snug" style={{ color: "var(--ink-faint)" }}>
          {sublabel}
        </p>
      )}
    </motion.div>
  );
}

export function MaturingBadge({ ageDays }: { ageDays?: number }) {
  const hours = ageDays !== undefined ? Math.round(ageDays * 24) : null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums"
      style={{
        backgroundColor: "var(--amber-soft)",
        color: "var(--amber)",
      }}
      title="Published less than 48 hours ago; excluded from outlier detection, cumulative views trend fit, and platform median views."
    >
      <Clock className="h-3 w-3 shrink-0" />
      <span>{hours !== null ? `Maturing (${hours}h)` : "Maturing (<48h)"}</span>
    </span>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2
          className="text-lg font-semibold tracking-tight"
          style={{ color: "var(--ink)" }}
        >
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-sm" style={{ color: "var(--ink-muted)" }}>
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
