import { lte, sql } from "drizzle-orm";
import { numberSeries } from "@orbit/db";
import { ConflictError, type AppTx, type RequestContext } from "@orbit/core";
import { FINANCE_FIRST_NUMBER_SET } from "./events";
import { financeMutation, MANAGE, parse, requireBooks, type Books } from "./internal";
import { calendarDate, setFirstNumberInput } from "./schemas";

export type NumberKind = (typeof numberSeries.$inferSelect)["kind"];

const seriesKey = [numberSeries.tenantId, numberSeries.kind, numberSeries.fiscalYear];

/** Six digits: with four letters and the year, a document number has at most 16 characters. */
const MAX_NUMBER = 999_999;

const prefixOf = (books: Books, kind: NumberKind): string =>
  ({ journal: "JE", invoice: books.invoicePrefix, credit_note: books.creditNotePrefix, debit_note: books.debitNotePrefix, quote: books.quotePrefix })[kind];

/** The year in which the financial year of `date` starts. */
export function fiscalYearOf(date: string, startMonth: number): number {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return month >= startMonth ? year : year - 1;
}

/**
 * Gives the next number of the series, for example INV-2026-0001. One statement creates or increases the counter and keeps its row locked
 * until the transaction ends: others wait, and a rollback gives the number back. Checks that depend on the order of numbers come after it.
 */
export async function nextNumber(tx: AppTx, ctx: RequestContext, kind: NumberKind, date: string): Promise<string> {
  const day = parse(calendarDate, date);
  const books = await requireBooks(tx, "share"); // a change of the prefix waits for a running issue
  const fiscalYear = fiscalYearOf(day, books.fiscalYearStartMonth);
  // updated_at differs from created_at from the first given number on: setFirstNumber relies on it.
  const updatedAt = sql`clock_timestamp()`;
  // Only document numbers have a limited length; the journal never stops.
  const setWhere = kind === "journal" ? undefined : lte(numberSeries.nextNumber, MAX_NUMBER);
  const [row] = await tx
    .insert(numberSeries)
    .values({ tenantId: ctx.tenantId, kind, fiscalYear, nextNumber: 2, updatedAt })
    .onConflictDoUpdate({ target: seriesKey, set: { nextNumber: sql`${numberSeries.nextNumber} + 1`, updatedAt }, setWhere })
    .returning({ next: numberSeries.nextNumber });
  if (!row) throw new ConflictError("series_full");
  return `${prefixOf(books, kind)}-${fiscalYear}-${String(row.next - 1).padStart(4, "0")}`;
}

/** For companies that move to Orbit during the year. Can be corrected until the series has given a number. */
export const setFirstNumber = financeMutation({
  name: "finance.numberSeries.setFirst",
  permission: MANAGE,
  input: setFirstNumberInput,
  run: async ({ tx, ctx, input, audit, emit }): Promise<void> => {
    await requireBooks(tx);
    const { kind, fiscalYear, firstNumber } = input;
    const [row] = await tx
      .insert(numberSeries)
      .values({ tenantId: ctx.tenantId, kind, fiscalYear, nextNumber: firstNumber })
      .onConflictDoUpdate({
        target: seriesKey,
        // updated_at stays as it is: it says whether a number was given (nextNumber).
        set: { nextNumber: firstNumber },
        setWhere: sql`${numberSeries.updatedAt} = ${numberSeries.createdAt}`,
      })
      .returning();
    if (!row) throw new ConflictError("series_used");
    audit({ action: "number_series.first_number_set", entityType: "number_series", entityId: row.id, after: { kind, fiscalYear, firstNumber } });
    emit(FINANCE_FIRST_NUMBER_SET, { tenantId: ctx.tenantId, kind, fiscalYear });
  },
});
