"use client";
import * as React from "react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "./button";
import { EmptyState, type EmptyStateProps } from "./empty-state";
import { Skeleton } from "./skeleton";
import { cn, focusRing } from "../lib/cn";
import { pageRange } from "../lib/page-range";

export type SortState = { id: string; desc: boolean } | null;

export type DataTableProps<TData> = {
  /** Visually hidden table caption; names the table for assistive tech. */
  caption: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- column value types vary per column
  columns: ColumnDef<TData, any>[];
  rows: TData[];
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

const defaultLabels: DataTableLabels = { previous: "Previous", next: "Next", outOfRangeTitle: "This page no longer exists", lastPage: "Go to last page", range: (a: number, b: number, t: number) => `${a}–${b} of ${t}` };

export function DataTable<TData>({
  caption, columns, rows, total, page, pageSize, onPageChange, sort, onSortChange, loading = false,
  empty = { title: "Nothing here yet" }, labels = defaultLabels, footer,
}: DataTableProps<TData>) {
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    rowCount: total,
    state: { sorting: sort ? [sort] : [], pagination: { pageIndex: page - 1, pageSize } },
  });
  const { from, to, lastPage, outOfRange } = pageRange(page, pageSize, total);
  const colCount = table.getVisibleLeafColumns().length;

  const toggleSort = (id: string) =>
    onSortChange(!sort || sort.id !== id ? { id, desc: false } : sort.desc ? null : { id, desc: true });

  return (
    <div className="rounded-(--radius-md) border border-border bg-surface-1">
      <table className="w-full border-collapse text-sm" aria-busy={loading}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-border text-left text-text-muted">
              {hg.headers.map((h) => {
                const sortable = h.column.getCanSort();
                const dir = sort?.id === h.column.id ? (sort.desc ? "descending" : "ascending") : "none";
                return (
                  <th key={h.id} scope="col" aria-sort={sortable ? dir : undefined} className="h-8 px-3 font-medium">
                    {h.isPlaceholder ? null : sortable ? (
                      <button type="button" onClick={() => toggleSort(h.column.id)} className={cn("inline-flex items-center gap-1 rounded-(--radius-sm) hover:text-text", focusRing)}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {dir === "ascending" && <ArrowUp aria-hidden className="size-3" />}
                        {dir === "descending" && <ArrowDown aria-hidden className="size-3" />}
                      </button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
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
              <tr key={row.id} className="orbit-transition border-b border-border last:border-0 hover:bg-surface-2">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="h-10 px-3">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {footer !== undefined ? (
        footer && <div className="flex items-center justify-between border-t border-border px-3 py-2 text-text-muted">{footer}</div>
      ) : (
      <div className="flex items-center justify-between border-t border-border px-3 py-2 text-text-muted">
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
