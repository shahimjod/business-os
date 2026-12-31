"use client";
import { t } from "@orbit/core/i18n";
import { DataTable, focusRing, type DataTableProps } from "@orbit/ui";
import { credit, debit } from "@/components/finance/amounts";
import { formatAmount } from "@/components/money";

type Line = { id: string; code: string; name: string; nameAr: string | null; amount: bigint };

const right = (text: string) => <span className="block text-right whitespace-nowrap tabular-nums">{text}</span>;

export function EntryLines({ lines, currency, total }: { lines: Line[]; currency: string; total: bigint }) {
  const columns: DataTableProps<Line>["columns"] = [
    {
      id: "account",
      header: t("finance.entry.account"),
      cell: ({ row: { original: l } }) => (
        <span className="flex flex-wrap items-baseline gap-x-2 py-1 wrap-normal">
          <span className="text-text-muted tabular-nums">{l.code}</span>
          <span>{l.name}</span>
          {l.nameAr && <span dir="rtl" lang="ar" className="text-text-muted">{l.nameAr}</span>}
        </span>
      ),
    },
    { id: "debit", header: () => right(t("finance.debit")), cell: ({ row }) => right(debit(row.original.amount, currency) ?? "—") },
    { id: "credit", header: () => right(t("finance.credit")), cell: ({ row }) => right(credit(row.original.amount, currency) ?? "—") },
  ];
  // The database guarantees that both sides add up to the total of the entry.
  const sum = formatAmount(total, currency);
  return (
    <div role="group" aria-label={t("finance.entry.lines")} tabIndex={0} className={`overflow-x-auto rounded-(--radius-md) ${focusRing}`}>
      <DataTable
        caption={t("finance.entry.lines")}
        columns={columns}
        rows={lines}
        getRowId={(l) => l.id}
        total={lines.length}
        page={1}
        pageSize={Math.max(lines.length, 1)}
        onPageChange={() => {}}
        sort={null}
        onSortChange={() => {}}
        footer={
          <span className="ml-auto flex flex-wrap justify-end gap-x-6 font-medium text-text tabular-nums">
            <span>{t("finance.entry.totalDebit", { amount: sum })}</span>
            <span>{t("finance.entry.totalCredit", { amount: sum })}</span>
          </span>
        }
      />
    </div>
  );
}
