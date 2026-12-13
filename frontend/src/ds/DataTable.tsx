import type { ReactNode } from "react";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  render: (row: T) => ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption?: string;
  emptyText?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  emptyText = "No rows available.",
  onRowClick,
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return (
      <div className="p-6 text-center text-[14px]" style={{ color: "var(--muted)" }}>
        {emptyText}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left text-[13px] leading-[20px] tabular-nums">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr
            className="sticky top-0 z-10 border-b"
            style={{
              backgroundColor: "var(--surface-2)",
              borderColor: "var(--line)",
            }}
          >
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`ds-label whitespace-nowrap px-4 py-2.5 ${col.align === "right" ? "text-right" : "text-left"} ${col.headerClassName ?? ""}`.trim()}
                style={{ color: "var(--muted)" }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`border-b last:border-b-0 ${onRowClick ? "cursor-pointer hover:bg-[var(--accent-soft)]" : ""}`}
              style={{
                borderColor: "var(--line)",
                backgroundColor: idx % 2 === 1 ? "var(--bg)" : "var(--surface)",
              }}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`whitespace-nowrap px-4 py-3 ${col.align === "right" ? "ds-table-num" : ""} ${col.cellClassName ?? ""}`.trim()}
                  style={{ color: "var(--ink)" }}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
