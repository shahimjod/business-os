import { asc, eq, inArray } from "drizzle-orm";
import { journalEntries, journalLines, ledgerAccounts } from "@orbit/db";
import { ConflictError, invalid, NotFoundError, writeAudit, type AppTx, type RequestContext } from "@orbit/core";
import { noNul } from "@orbit/core/contact";
import { z } from "zod";
import { actor, mapUnique, parse, requireBooks } from "./internal";
import { nextNumber } from "./numbers";
import { calendarDate } from "./schemas";

const MAX_AMOUNT = 2n ** 63n - 1n; // Postgres bigint

const reversal = z.object({ entryId: z.uuid() });
const newEntry = z.object({
  date: calendarDate,
  /** What the entry comes from. Each source is posted once. */
  source: z.object({ type: z.string().min(1).max(50).refine(noNul), id: z.uuid() }),
  memo: z.string().max(500).refine(noNul).nullable(),
  /** Base currency, minor units: positive is debit, negative is credit. */
  lines: z.array(z.object({ accountId: z.uuid(), amount: z.bigint() })),
});
export type NewEntry = z.input<typeof newEntry>;
export type PostedEntry = { id: string; entryNo: string };

/**
 * Posts one entry in the caller's transaction, in the base currency. Adds up lines per account and leaves out 0.
 * The caller checked the permission, and whether a chosen account is archived or of the right type.
 */
export async function postEntry(tx: AppTx, ctx: RequestContext, input: NewEntry, reversesEntryId: string | null = null): Promise<PostedEntry> {
  const { date, source, memo, lines } = parse(newEntry, input);
  const sums = new Map<string, bigint>();
  for (const l of lines) sums.set(l.accountId, (sums.get(l.accountId) ?? 0n) + l.amount);
  const amounts = [...sums].filter(([, amount]) => amount !== 0n);
  const total = amounts.reduce((sum, [, a]) => (a > 0n ? sum + a : sum), 0n);
  if (!amounts.length || amounts.reduce((sum, [, a]) => sum + a, 0n) !== 0n) throw invalid("lines", "debit and credit must be equal and not 0");
  if (total > MAX_AMOUNT) throw invalid("lines", "amount too large");

  // FOR SHARE: a change of the lock date waits for this transaction, or is seen here.
  const books = await requireBooks(tx, "share");
  if (books.lockDate && date <= books.lockDate) throw new ConflictError("books_locked");
  const ids = amounts.map(([id]) => id);
  const known = await tx.select({ id: ledgerAccounts.id }).from(ledgerAccounts).where(inArray(ledgerAccounts.id, ids));
  if (known.length !== ids.length) throw new NotFoundError("account"); // unknown and other-tenant (RLS) look the same

  const entryNo = await nextNumber(tx, ctx, "journal", date);
  const posted = () => new ConflictError(reversesEntryId ? "already_reversed" : "already_posted");
  const [entry] = await mapUnique(
    tx
      .insert(journalEntries)
      .values({
        tenantId: ctx.tenantId,
        entryNo,
        entryDate: date,
        currency: books.baseCurrency,
        sourceType: source.type,
        sourceId: source.id,
        reversesEntryId,
        memo,
        createdBy: actor(ctx),
        lineCount: amounts.length,
        total,
      })
      .returning(),
    { journal_entries_tenant_source_uq: posted, journal_entries_tenant_reverses_uq: posted },
  );
  await tx.insert(journalLines).values(
    amounts.map(([accountId, amount], i) => ({
      tenantId: ctx.tenantId,
      entryId: entry!.id,
      accountId,
      position: i + 1,
      amount,
      currency: books.baseCurrency,
      currencyAmount: amount,
    })),
  );
  await writeAudit(tx, ctx, { action: "journal_entry.posted", entityType: "journal_entry", entityId: entry!.id, after: entry });
  return { id: entry!.id, entryNo };
}

/** Posts the same lines with swapped signs. An entry is reversed once. Works on archived accounts too. */
export async function reverseEntry(
  tx: AppTx,
  ctx: RequestContext,
  input: { entryId: string; date: string; memo: string | null },
): Promise<PostedEntry> {
  const { entryId } = parse(reversal, input);
  const { date, memo } = input; // checked by postEntry
  const lines = await tx
    .select({ accountId: journalLines.accountId, amount: journalLines.amount })
    .from(journalLines)
    .where(eq(journalLines.entryId, entryId))
    .orderBy(asc(journalLines.position));
  if (!lines.length) throw new NotFoundError("journal entry"); // every entry has lines
  const swapped = lines.map((l) => ({ ...l, amount: -l.amount }));
  return postEntry(tx, ctx, { date, source: { type: "reversal", id: entryId }, memo, lines: swapped }, entryId);
}
