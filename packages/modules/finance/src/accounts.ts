import { asc, eq, getTableColumns, sql } from "drizzle-orm";
import { journalLines, ledgerAccounts } from "@orbit/db";
import { ConflictError, defined, NotFoundError, type AppTx } from "@orbit/core";
import { idInput } from "@orbit/core/contact";
import { z } from "zod";
import { FINANCE_ACCOUNT_ARCHIVED, FINANCE_ACCOUNT_CREATED, FINANCE_ACCOUNT_UPDATED } from "./events";
import { financeMutation, financeQuery, MANAGE, mapUnique, requireBooks, VIEW } from "./internal";
import { lastOpenings, type OpeningBalance } from "./opening-balances";
import { createAccountInput, updateAccountInput } from "./schemas";

export type Account = typeof ledgerAccounts.$inferSelect;
/** `balance` is in the base currency, minor units: positive is debit, negative is credit. */
export type AccountWithBalance = Account & { balance: bigint; opening: OpeningBalance | null };

const codeTaken = { ledger_accounts_tenant_code_uq: () => new ConflictError("account_code_taken") };

async function lockAccount(tx: AppTx, id: string): Promise<Account> {
  const [a] = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, id)).for("update");
  if (!a) throw new NotFoundError("account"); // RLS hides other tenants' rows
  if (a.archivedAt) throw new ConflictError("archived");
  return a;
}

/** All accounts by code, archived ones included: their balances count too, so that all balances add up to 0. */
export const listAccounts = financeQuery({
  name: "finance.account.list",
  permission: VIEW,
  input: z.object({}),
  run: async ({ tx }): Promise<AccountWithBalance[]> => {
    const accounts = await tx
      .select({ ...getTableColumns(ledgerAccounts), balance: sql`coalesce(sum(${journalLines.amount}), 0)`.mapWith(BigInt) })
      .from(ledgerAccounts)
      .leftJoin(journalLines, eq(journalLines.accountId, ledgerAccounts.id))
      .groupBy(ledgerAccounts.id)
      .orderBy(asc(ledgerAccounts.code));
    // A second query: joined to the lines above, it would multiply the sums.
    const openings = new Map((await lastOpenings(tx)).filter((o) => !o.reversed).map(({ accountId, entryId, date, amount }) => [accountId, { entryId, date, amount }]));
    // Account 3900 has a line in every opening entry, but no opening balance of its own.
    return accounts.map((a) => ({ ...a, opening: a.systemKey === "opening_balance" ? null : (openings.get(a.id) ?? null) }));
  },
});

export const createAccount = financeMutation({
  name: "finance.account.create",
  permission: MANAGE,
  input: createAccountInput,
  run: async ({ tx, ctx, input, audit, emit }): Promise<Account> => {
    await requireBooks(tx); // an earlier account could take the code of a default account
    const [after] = await mapUnique(tx.insert(ledgerAccounts).values({ tenantId: ctx.tenantId, ...input }).returning(), codeTaken);
    audit({ action: "ledger_account.created", entityType: "ledger_account", entityId: after!.id, after });
    emit(FINANCE_ACCOUNT_CREATED, { tenantId: ctx.tenantId, accountId: after!.id });
    return after!;
  },
});

/** Code and names only: the type of an account and whether it takes payments never change. */
export const updateAccount = financeMutation({
  name: "finance.account.update",
  permission: MANAGE,
  input: updateAccountInput,
  run: async ({ tx, ctx, input: { id, ...rest }, audit, emit }): Promise<Account> => {
    const before = await lockAccount(tx, id);
    const patch = defined(rest);
    if (!Object.keys(patch).length) return before;
    const [after] = await mapUnique(
      tx.update(ledgerAccounts).set({ ...patch, updatedAt: new Date() }).where(eq(ledgerAccounts.id, id)).returning(),
      codeTaken,
    );
    audit({ action: "ledger_account.updated", entityType: "ledger_account", entityId: id, before, after });
    emit(FINANCE_ACCOUNT_UPDATED, { tenantId: ctx.tenantId, accountId: id });
    return after!;
  },
});

export const archiveAccount = financeMutation({
  name: "finance.account.archive",
  permission: MANAGE,
  input: idInput,
  run: async ({ tx, ctx, input: { id }, audit, emit }): Promise<Account> => {
    const before = await lockAccount(tx, id);
    if (before.systemKey) throw new ConflictError("system_account");
    const now = new Date();
    const [after] = await tx.update(ledgerAccounts).set({ archivedAt: now, updatedAt: now }).where(eq(ledgerAccounts.id, id)).returning();
    audit({ action: "ledger_account.archived", entityType: "ledger_account", entityId: id, before, after });
    emit(FINANCE_ACCOUNT_ARCHIVED, { tenantId: ctx.tenantId, accountId: id });
    return after!;
  },
});
