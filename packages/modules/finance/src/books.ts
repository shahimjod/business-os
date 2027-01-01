import { and, eq, ne, or, sql } from "drizzle-orm";
import { financeSettings, ledgerAccounts, salesDocuments, tenants } from "@orbit/db";
import { ConflictError, defined, invalid, NotFoundError, ValidationError, type AppTx } from "@orbit/core";
import { ensureStandardCategory, ensureTaxRate } from "@orbit/module-org/service";
import { z } from "zod";
import { countryRules, type BooksValues, type CountryRules, type Need } from "./countries";
import { FINANCE_BOOKS_CREATED, FINANCE_BOOKS_UPDATED } from "./events";
import { FieldConflict, financeMutation, financeQuery, MANAGE, requireBooks, VIEW, type Books } from "./internal";
import { setupBooksInput, updateBooksInput } from "./schemas";

/** Rules over several fields, checked on the whole row. Names every wrong field. */
function assertBooks(b: BooksValues): void {
  const issues: ValidationError["issues"] = [];
  const need: Need = (ok, path, message) => {
    if (!ok) issues.push(...invalid(path, message).issues);
  };
  need(b.creditNotePrefix !== b.invoicePrefix, "creditNotePrefix", "the prefixes must differ");
  need(b.quotePrefix !== b.invoicePrefix && b.quotePrefix !== b.creditNotePrefix, "quotePrefix", "the prefixes must differ");
  need(![b.invoicePrefix, b.creditNotePrefix, b.quotePrefix].includes(b.debitNotePrefix), "debitNotePrefix", "the prefixes must differ");
  countryRules(b.country).checkBooks(b, need);
  if (issues.length) throw new ValidationError(issues);
}

/** In the order of migration 0025. One is always free, because only three can be taken. */
const DEBIT_NOTE_PREFIXES = ["DN", "DBN", "DEB", "DNT"];

async function ensureTaxRates(rules: CountryRules, write: Parameters<typeof ensureTaxRate>[0]): Promise<void> {
  if (!rules.defaultTaxRates.length) return;
  await ensureStandardCategory(write); // first, so that an old "VAT 15%" counts as existing
  for (const rate of rules.defaultTaxRates) await ensureTaxRate(write, rate);
}

const PREFIXES = { invoicePrefix: "invoice", creditNotePrefix: "credit_note", debitNotePrefix: "debit_note", quotePrefix: "quote" } as const;

/** Numbers are unique across all types (D18), so a prefix stays with the type that gave a number with it. */
async function assertPrefixesUnused(tx: AppTx, patch: Partial<Record<keyof typeof PREFIXES, string>>): Promise<void> {
  const fields = (Object.keys(PREFIXES) as (keyof typeof PREFIXES)[]).filter((f) => patch[f]);
  if (!fields.length) return;
  const prefix = sql<string>`split_part(${salesDocuments.number}, '-', 1)`;
  const taken = or(...fields.map((f) => and(eq(prefix, patch[f]!), ne(salesDocuments.type, PREFIXES[f]))));
  const used = await tx.selectDistinct({ prefix }).from(salesDocuments).where(taken);
  if (used.length) throw new FieldConflict("prefix_used", fields.filter((f) => used.some((u) => u.prefix === patch[f])));
}

/** Creates settings, accounts and the tax rates of the country. Currency and financial year are the books' own copy from here on. */
export const setupBooks = financeMutation({
  name: "finance.books.setup",
  permission: MANAGE,
  input: setupBooksInput,
  run: async ({ tx, ctx, input, audit, auditMany, emit }): Promise<Books> => {
    // tenants has no RLS: always filter by id.
    const [org] = await tx
      .select({ baseCurrency: tenants.baseCurrency, fiscalYearStartMonth: tenants.fiscalYearStartMonth })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId));
    if (!org) throw new NotFoundError("organization");
    const { notRegistered, ...details } = input;
    const taken = [input.invoicePrefix, input.creditNotePrefix, input.quotePrefix];
    const debitNotePrefix = input.debitNotePrefix ?? DEBIT_NOTE_PREFIXES.find((p) => !taken.includes(p))!;
    const values = { ...details, ...org, debitNotePrefix };
    const rules = countryRules(input.country);
    assertBooks({ ...values, notRegistered });
    // A second call at the same moment waits here for the first one.
    const [books] = await tx
      .insert(financeSettings)
      .values({ tenantId: ctx.tenantId, ...values })
      .onConflictDoNothing({ target: financeSettings.tenantId })
      .returning();
    if (!books) throw new ConflictError("books_exist");
    audit({ action: "books.created", entityType: "finance_settings", entityId: books.id, after: books });
    emit(FINANCE_BOOKS_CREATED, { tenantId: ctx.tenantId });
    const accounts = await tx.insert(ledgerAccounts).values(rules.defaultAccounts.map((a) => ({ tenantId: ctx.tenantId, ...a }))).returning();
    auditMany(accounts.map((after) => ({ action: "ledger_account.created", entityType: "ledger_account", entityId: after.id, after })));
    await ensureTaxRates(rules, { tx, ctx, audit, emit });
    return books;
  },
});

/** The settings of the books, or null before setup. */
export const getBooks = financeQuery({
  name: "finance.books.get",
  permission: VIEW,
  input: z.object({}),
  run: async ({ tx }): Promise<Books | null> => (await tx.select().from(financeSettings))[0] ?? null,
});

export const updateBooks = financeMutation({
  name: "finance.books.update",
  permission: MANAGE,
  input: updateBooksInput,
  run: async ({ tx, ctx, input, audit, emit }): Promise<Books> => {
    const before = await requireBooks(tx, "update"); // waits for running postings, see postEntry
    const { notRegistered, ...patch } = defined(input);
    if (!Object.keys(patch).length && notRegistered === undefined) return before;
    const next = { ...before, ...patch };
    const rules = countryRules(next.country);
    if (rules.defaultAccounts !== countryRules(before.country).defaultAccounts) throw new FieldConflict("country_fixed", ["country"]);
    // The lock above makes a running issue, which reads the settings FOR SHARE, finish first.
    const fixed = rules.fixedAfterIssue(before, next);
    if (fixed.length) {
      const [issued] = await tx.select({ id: salesDocuments.id }).from(salesDocuments).where(eq(salesDocuments.status, "issued")).limit(1);
      if (issued) throw new FieldConflict("registration_fixed", fixed);
    }
    assertBooks({
      ...next,
      notRegistered: notRegistered ?? !(before.taxNumber || next.taxNumber),
      // A company without a tax number was never asked, so the saved default is no answer.
      einvoiceRequired: before.taxNumber ? next.einvoiceRequired : patch.einvoiceRequired,
    });
    if (!Object.keys(patch).length) return before;
    await assertPrefixesUnused(tx, patch);
    const [after] = await tx.update(financeSettings).set({ ...patch, updatedAt: new Date() }).where(eq(financeSettings.id, before.id)).returning();
    audit({ action: "books.updated", entityType: "finance_settings", entityId: before.id, before, after });
    emit(FINANCE_BOOKS_UPDATED, { tenantId: ctx.tenantId, changed: Object.keys(patch) });
    if (after!.country !== before.country) await ensureTaxRates(rules, { tx, ctx, audit, emit });
    return after!;
  },
});
