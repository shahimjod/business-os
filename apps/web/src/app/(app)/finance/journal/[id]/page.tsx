import Link from "next/link";
import { notFound } from "next/navigation";
import { NotFoundError, ValidationError } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { getJournalEntry } from "@orbit/module-finance/service";
import { Badge, focusRing } from "@orbit/ui";
import { formatDate } from "@/components/finance/dates";
import { guardFinance } from "@/components/finance/guard";
import { ModuleRecordPage } from "@/components/module/record-page";
import { formatAmount } from "@/components/money";
import { EntryLines } from "./entry-lines";

export const instant = false;

/** Journal entry. Missing, foreign and malformed ids all 404. */
export default async function JournalEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx } = await guardFinance();
  const entry = await getJournalEntry(ctx, { id }).catch((e: unknown) => {
    if (e instanceof NotFoundError || e instanceof ValidationError) notFound();
    throw e;
  });
  return (
    <ModuleRecordPage
      breadcrumb={{ label: t("nav.financeJournal"), href: "/finance/journal" }}
      title={entry.entryNo}
      avatar={null}
      badge={entry.reversesEntryId && <Badge>{t("finance.journal.reversal")}</Badge>}
      summary={[formatDate(entry.entryDate), formatAmount(entry.total, entry.currency), ...(entry.memo ? [entry.memo] : [])]}
      actions={
        entry.reversesEntryId && (
          <Link href={`/finance/journal/${entry.reversesEntryId}`} className={`rounded-(--radius-sm) text-sm text-accent-text underline ${focusRing}`}>
            {t("finance.entry.reversed")}
          </Link>
        )
      }
      sections={[
        {
          id: "lines",
          label: t("finance.entry.lines"),
          count: entry.lineCount,
          content: <EntryLines lines={entry.lines} currency={entry.currency} total={entry.total} />,
        },
      ]}
    />
  );
}
