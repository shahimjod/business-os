import { asc, desc, eq, sql } from "drizzle-orm";
import { journalEntries, journalLines, ledgerAccounts } from "@orbit/db";
import { decodeListCursor, encodeListCursor, invalid, NotFoundError } from "@orbit/core";
import { idInput } from "@orbit/core/contact";
import { financeQuery, VIEW } from "./internal";
import { calendarDate, listJournalInput } from "./schemas";

export type JournalEntry = typeof journalEntries.$inferSelect;
/** `amount` is in the base currency, minor units: positive is debit, negative is credit. */
export type JournalLine = { id: string; accountId: string; code: string; name: string; nameAr: string | null; amount: bigint };

/** The shared list cursor holds a text key and an id. The key is the entry date here. */
function decodeCursor(cursor: string): [string, string] {
  const [date, id] = decodeListCursor(cursor, "name", "desc");
  if (!calendarDate.safeParse(date).success) throw invalid("cursor", "invalid cursor");
  return [date, id];
}

/** Entries without their lines, the newest date first. */
export const listJournal = financeQuery({
  name: "finance.journal.list",
  permission: VIEW,
  input: listJournalInput,
  run: async ({ tx, input }): Promise<{ items: JournalEntry[]; nextCursor: string | null }> => {
    const after = input.cursor ? decodeCursor(input.cursor) : undefined;
    const rows = await tx
      .select()
      .from(journalEntries)
      .where(after && sql`(${journalEntries.entryDate}, ${journalEntries.id}) < (${after[0]}::date, ${after[1]}::uuid)`)
      .orderBy(desc(journalEntries.entryDate), desc(journalEntries.id))
      .limit(input.limit + 1);
    const items = rows.slice(0, input.limit);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > input.limit && last ? encodeListCursor("name", "desc", last.entryDate, last.id) : null };
  },
});

export const getJournalEntry = financeQuery({
  name: "finance.journal.get",
  permission: VIEW,
  input: idInput,
  run: async ({ tx, input }): Promise<JournalEntry & { lines: JournalLine[] }> => {
    const [entry] = await tx.select().from(journalEntries).where(eq(journalEntries.id, input.id));
    if (!entry) throw new NotFoundError("journal entry");
    const lines = await tx
      .select({
        id: journalLines.id,
        accountId: journalLines.accountId,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        nameAr: ledgerAccounts.nameAr,
        amount: journalLines.amount,
      })
      .from(journalLines)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, journalLines.accountId))
      .where(eq(journalLines.entryId, entry.id))
      .orderBy(asc(journalLines.position));
    return { ...entry, lines };
  },
});
