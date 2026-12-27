"use client";
import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { Badge, buttonVariants, DataTable, focusRing, type DataTableProps } from "@orbit/ui";
import { formatDate } from "@/components/finance/dates";
import { ModuleListPage } from "@/components/module/list-page";
import { formatAmount } from "@/components/money";

type Item = { id: string; entryNo: string; entryDate: string; memo: string | null; reversesEntryId: string | null; total: bigint; currency: string };
const LIST = "/finance/journal";

const columns: DataTableProps<Item>["columns"] = [
  { id: "date", header: t("finance.journal.date"), cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.entryDate)}</span> },
  {
    id: "number",
    header: t("finance.journal.number"),
    cell: ({ row }) => (
      <span className="flex items-center gap-2">
        <Link href={`${LIST}/${row.original.id}`} className={`rounded-(--radius-sm) font-medium whitespace-nowrap text-accent-text hover:underline ${focusRing}`}>
          {row.original.entryNo}
        </Link>
        {row.original.reversesEntryId && <Badge>{t("finance.journal.reversal")}</Badge>}
      </span>
    ),
  },
  { id: "memo", header: t("finance.journal.memo"), cell: ({ row }) => <span className="block min-w-48 py-1">{row.original.memo ?? "—"}</span> },
  {
    id: "total",
    header: () => <span className="block text-right">{t("finance.journal.total")}</span>,
    cell: ({ row }) => <span className="block text-right whitespace-nowrap tabular-nums">{formatAmount(row.original.total, row.original.currency)}</span>,
  },
];

/** Pages through the cursor in the address, so Back and reload work and no action is needed. */
export function JournalView({ items, nextCursor, first }: { items: Item[]; nextCursor: string | null; first: boolean }) {
  const link = buttonVariants({ variant: "secondary", size: "sm" });
  return (
    <ModuleListPage title={t("nav.financeJournal")} search={<p className="text-sm text-text-muted">{t("finance.journal.subtitle")}</p>} activeFilterCount={0}>
      <DataTable
        caption={t("nav.financeJournal")}
        columns={columns}
        rows={items}
        getRowId={(e) => e.id}
        total={items.length}
        page={1}
        pageSize={Math.max(items.length, 1)}
        onPageChange={() => {}}
        sort={null}
        onSortChange={() => {}}
        empty={{ title: t("finance.journal.empty"), description: t("finance.journal.emptyBody") }}
        footer={
          (!first || nextCursor) && (
            <nav aria-label={t("finance.journal.pages")} className="flex w-full justify-between gap-2">
              {first ? <span /> : <Link href={LIST} className={link}>{t("finance.journal.newest")}</Link>}
              {nextCursor && <Link href={`${LIST}?cursor=${encodeURIComponent(nextCursor)}`} className={link}>{t("finance.journal.older")}</Link>}
            </nav>
          )
        }
      />
    </ModuleListPage>
  );
}
