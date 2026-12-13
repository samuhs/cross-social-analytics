export interface ChartLegendItem {
  id: string;
  label: string;
  color: string;
  dashArray?: string;
}

export interface ChartLegendProps {
  items: ChartLegendItem[];
}

export function ChartLegend({ items }: ChartLegendProps) {
  return (
    <ul className="flex flex-wrap items-center gap-4 text-[13px] leading-[18px]" aria-label="Chart legend">
      {items.map((item) => (
        <li
          key={item.id}
          className="inline-flex items-center gap-2 font-medium"
          style={{ color: "var(--ink)" }}
        >
          {item.dashArray !== undefined ? (
            <svg width={18} height={8} viewBox="0 0 18 8" aria-hidden="true" className="shrink-0">
              <line
                x1={0}
                y1={4}
                x2={18}
                y2={4}
                stroke={item.color}
                strokeWidth={2.5}
                strokeDasharray={item.dashArray === "0" ? undefined : item.dashArray}
              />
            </svg>
          ) : (
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
          )}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
