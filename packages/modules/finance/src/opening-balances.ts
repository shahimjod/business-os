import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { journalEntries, journalLines, ledgerAccounts, tenants } from "@orbit/db";
import { ConflictError, invalid, NotFoundError, type AppTx, type RequestContext } from "@orbit/core";
import { z } from "zod";
import { FINANCE_OPENING_BALANCE_SET } from "./events";
import { FieldConflict, financeMutation, financeQuery, MANAGE, VIEW } from "./internal";
import { postEntry, reverseEntry } from "./posting";
import { setOpeningBalanceInput } from "./schemas";

const SOURCE = "opening_balance";
/** 3900 is the other side of every opening balance. Receivables must always equal the open invoices. */
const REFUSED = ["opening_balance", "receivable"];

/** `amount` is signed like the ledger: positive is debit, negative is credit. */
export type OpeningBalance = { entryId: string; date: string; amount: bigint };

/**
 * The last opening entry per account, reversed or not. Each opening entry has the one before it as its source, and the first one
 * has the account, so the last one is the one that is no source. The lines on account 3900 are in the result too.
 */
export async function lastOpenings(tx: AppTx, accountId?: string): Promise<(OpeningBalance & { accountId: string; reversed: boolean })[]> {
  const next = alias(journalEntries, "next");
  const reversal = alias(journalEntries, "reversal");
  const rows = await tx
    .select({ accountId: journalLines.accountId, entryId: journalEntries.id, date: journalEntries.entryDate, amount: journalLines.amount, reversalId: reversal.id })
    .from(journalEntries)
    .innerJoin(journalLines, eq(journalLines.entryId, journalEntries.id))
    .leftJoin(next, and(eq(next.sourceType, SOURCE), eq(next.sourceId, journalEntries.id)))
    .leftJoin(reversal, eq(reversal.reversesEntryId, journalEntries.id))
    .where(and(eq(journalEntries.sourceType, SOURCE), isNull(next.id), accountId ? eq(journalLines.accountId, accountId) : undefined));
  return rows.map(({ reversalId, ...row }) => ({ ...row, reversed: reversalId !== null }));
}

/** Today in the tenant's time zone, from the database clock (as in the CRM). */
async function tenantToday(tx: AppTx, ctx: RequestContext): Promise<string> {
  // tenants has no RLS: always filter by id.
  const [row] = await tx
    .select({ today: sql<string>`(now() at time zone ${tenants.timeZone})::date::text` })
    .from(tenants)
    .where(eq(tenants.id, ctx.tenantId));
  if (!row) throw new NotFoundError("tenant");
  return row.today;
}

/** The date that forms start with. */
export const getToday = financeQuery({
  name: "finance.today",
  permission: VIEW,
  input: z.object({}),
  run: ({ tx, ctx }): Promise<string> => tenantToday(tx, ctx),
});

/** Sets, corrects or (amount 0) removes what an account had before its first posting in Orbit. */
export const setOpeningBalance = financeMutation({
  name: "finance.openingBalance.set",
  permission: MANAGE,
  input: setOpeningBalanceInput,
  run: async ({ tx, ctx, input: { accountId, date, amount, expectedEntryId }, emit }): Promise<void> => {
    // One change per tenant at a time: a correction takes the journal numbers of two financial years, and two corrections in
    // opposite directions would wait for each other. Not FOR UPDATE, which would also block the postings on these accounts.
    const [other] = await tx.select({ id: ledgerAccounts.id }).from(ledgerAccounts).where(eq(ledgerAccounts.systemKey, "opening_balance")).for("no key update");
    if (!other) throw new NotFoundError("books");
    const [account] = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, accountId)).for("no key update");
    if (!account) throw new NotFoundError("account"); // RLS hides other tenants' rows
    if (account.archivedAt) throw new ConflictError("archived");
    if (account.systemKey && REFUSED.includes(account.systemKey)) throw new ConflictError("opening_balance_refused");

    const [last] = await lastOpenings(tx, accountId);
    const current = last && !last.reversed ? last : null;
    if ((current?.entryId ?? null) !== expectedEntryId) throw new ConflictError("opening_balance_changed");
    if (!current && amount === 0n) throw invalid("amount", "there is no opening balance to remove");
    if (date > (await tenantToday(tx, ctx))) throw new FieldConflict("opening_balance_future", ["date"]);
    if (current && current.date === date && current.amount === amount) return;

    const memo = "Opening balance";
    // With its own date, so that the balances of past days are right too.
    if (current) await reverseEntry(tx, ctx, { entryId: current.entryId, date: current.date, memo });
    if (amount !== 0n) {
      await postEntry(tx, ctx, {
        date,
        source: { type: SOURCE, id: last?.entryId ?? accountId },
        memo,
        lines: [
          { accountId, amount },
          { accountId: other.id, amount: -amount },
        ],
      });
    }
    emit(FINANCE_OPENING_BALANCE_SET, { tenantId: ctx.tenantId, accountId });
  },
});
