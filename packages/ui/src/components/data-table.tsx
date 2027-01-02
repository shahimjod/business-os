"use client";
import * as React from "react";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "./button";
import { EmptyState, type EmptyStateProps } from "./empty-state";
import { Skeleton } from "./skeleton";
import { cn, focusRing } from "../lib/cn";
import { pageRange } from "../lib/page-range";
import { uniqueRows } from "../lib/unique-rows";

export type SortState = { id: string; desc: boolean } | null;

export type DataTableProps<TData> = {
  /** Visually hidden table caption; names the table for assistive tech. */
  caption: string;
  /** `header` and `cell` are called, not mounted: no hooks in them and no component as the value; return `<X />`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- column value types vary per column
  columns: ColumnDef<TData, any>[];
  rows: TData[];
  /** The record's own id. Row state (open menus and dialogs, focus) follows it, not the row's position. */
  getRowId: (row: TData) => string;
  total: number;
  /** 1-based page number. */
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  sort: SortState;
  onSortChange: (sort: SortState) => void;
  loading?: boolean;
  empty?: EmptyStateProps;
  labels?: DataTableLabels;
  /** Replaces the page pager, e.g. a "Load more" button for cursor-paged lists (pass page=1, pageSize=rows.length, total=rows.length). */
  footer?: React.ReactNode;
};

export type DataTableLabels = {
  previous: string;
  next: string;
  range: (from: number, to: number, total: number) => string;
  outOfRangeTitle: string;
  lastPage: string;
};

// Calls the header or cell instead of mounting it (TanStack's flexRender): views rebuild their columns on every
// render, so a mounted function is a new component type each time and loses its open dialog and focus. No hooks in them.
const renderColumn = <P,>(content: string | ((props: P) => React.ReactNode) | undefined, props: P) =>
  typeof content === "function" ? content(props) : content;

const defaultLabels: DataTableLabels = { previous: "Previous", next: "Next", outOfRangeTitle: "This page no longer exists", lastPage: "Go to last page", range: (a: number, b: number, t: number) => `${a}–${b} of ${t}` };

/** Stays in the visible part when the list page scrolls a wide table sideways. px-5: 100cqw includes the scroll bar. */
const footerRow = "sticky left-0 flex max-w-[100cqw] items-center justify-between border-t border-border px-5 py-2 text-text-muted";

export function DataTable<TData>({
  caption, columns, rows, getRowId, total, page, pageSize, onPageChange, sort, onSortChange, loading = false,
  empty = { title: "Nothing here yet" }, labels = defaultLabels, footer,
}: DataTableProps<TData>) {
  const data = uniqueRows(rows, getRowId);
  const table = useReactTable({
    data,
    columns,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    rowCount: total,
    state: { sorting: sort ? [sort] : [], pagination: { pageIndex: page - 1, pageSize } },
  });
  const { from, to, lastPage, outOfRange } = pageRange(page, pageSize, total);
  const colCount = table.getVisibleLeafColumns().length;

  // A row that leaves (archived, filtered out) takes focus with it to <body>; the table takes it instead.
  // Focus events bubble through portals, so a dialog a cell opened counts as its row.
  const tableRef = React.useRef<HTMLTableElement>(null);
  const focusedRow = React.useRef<string | null>(null);
  React.useEffect(() => {
    const id = focusedRow.current;
    if (loading || id === null || rows.some((r) => getRowId(r) === id)) return;
    // After the closing dialog's own focus return, which Radix runs in a timeout.
    setTimeout(() => {
      focusedRow.current = null;
      if (document.activeElement === document.body) tableRef.current?.focus({ preventScroll: true });
    });
  });

  const toggleSort = (id: string) =>
    onSortChange(!sort || sort.id !== id ? { id, desc: false } : sort.desc ? null : { id, desc: true });

  return (
    <div className="relative w-fit min-w-full rounded-(--radius-md) border border-border bg-surface-1">
      <table ref={tableRef} tabIndex={-1} className={cn("w-full border-collapse text-sm [&_td]:border-border [&_td+td]:border-l [&_th]:border-border [&_th+th]:border-l", focusRing, "focus-visible:-outline-offset-2")} aria-busy={loading}>
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-2">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b-2 border-border text-left text-text-muted">
              {hg.headers.map((h) => {
                const sortable = h.column.getCanSort();
                const dir = sort?.id === h.column.id ? (sort.desc ? "descending" : "ascending") : "none";
                return (
                  <th key={h.id} scope="col" aria-sort={sortable ? dir : undefined} className="h-8 px-3 font-medium first:rounded-tl-(--radius-md) last:rounded-tr-(--radius-md)">
                    {h.isPlaceholder ? null : sortable ? (
                      <button type="button" onClick={() => toggleSort(h.column.id)} className={cn("inline-flex items-center gap-1 rounded-(--radius-sm) hover:text-text", focusRing)}>
                        {renderColumn(h.column.columnDef.header, h.getContext())}
                        {dir === "ascending" && <ArrowUp aria-hidden className="size-3" />}
                        {dir === "descending" && <ArrowDown aria-hidden className="size-3" />}
                      </button>
                    ) : (
                      renderColumn(h.column.columnDef.header, h.getContext())
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: Math.min(pageSize, 5) }, (_, i) => (
              <tr key={i} className="border-b border-border last:border-0">
                {Array.from({ length: colCount }, (_, c) => (
                  <td key={c} className="h-10 px-3"><Skeleton /></td>
                ))}
              </tr>
            ))
          ) : outOfRange ? (
            <tr>
              <td colSpan={colCount}>
                <EmptyState
                  title={labels.outOfRangeTitle}
                  action={<Button variant="secondary" onClick={() => onPageChange(lastPage)}>{labels.lastPage}</Button>}
                />
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={colCount}><EmptyState {...empty} /></td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => (
              <tr key={row.id} onFocus={() => (focusedRow.current = row.id)} className="orbit-transition border-b border-border last:border-0 hover:bg-surface-2">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="h-10 px-3">{renderColumn(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {footer !== undefined ? (
        footer && <div className={footerRow}>{footer}</div>
      ) : (
      <div className={footerRow}>
        <span aria-live="polite">{labels.range(from, to, total)}</span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => onPageChange(Math.min(page - 1, lastPage))}>{labels.previous}</Button>
          <Button variant="secondary" size="sm" disabled={page >= lastPage || loading} onClick={() => onPageChange(page + 1)}>{labels.next}</Button>
        </div>
      </div>
      )}
    </div>
  );
}
