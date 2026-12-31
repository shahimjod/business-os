import { eq } from "drizzle-orm";
import { financeSettings, ledgerAccounts, tenants } from "@orbit/db";
import { ConflictError, defined, invalid, NotFoundError, ValidationError } from "@orbit/core";
import { ensureStandardCategory, ensureTaxRate } from "@orbit/module-org/service";
import { z } from "zod";
import { DEFAULT_ACCOUNTS } from "./default-accounts";
import { FINANCE_BOOKS_CREATED, FINANCE_BOOKS_UPDATED } from "./events";
import { financeMutation, financeQuery, MANAGE, requireBooks, VIEW, type Books } from "./internal";
import { setupBooksInput, updateBooksInput } from "./schemas";

/** Rules over several fields, checked on the whole row. Names every wrong field. */
function assertBooks(b: Omit<typeof financeSettings.$inferInsert, "tenantId">): void {
  const issues: ValidationError["issues"] = [];
  const need = (ok: unknown, path: string, message: string) => {
    if (!ok) issues.push(...invalid(path, message).issues);
  };
  need(b.creditNotePrefix !== b.invoicePrefix, "creditNotePrefix", "the prefixes must differ");
  need(b.quotePrefix !== b.invoicePrefix && b.quotePrefix !== b.creditNotePrefix, "quotePrefix", "the prefixes must differ");
  need(![b.invoicePrefix, b.creditNotePrefix, b.quotePrefix].includes(b.debitNotePrefix), "debitNotePrefix", "the prefixes must differ");
  if (b.country === "SA") {
    need(b.baseCurrency === "SAR", "country", "Saudi books need SAR as the currency of the organization");
    need(b.legalNameAr, "legalNameAr", "required for Saudi books");
    need(b.addressAr, "addressAr", "required for Saudi books");
    need(/^3\d{13}3$/.test(b.taxNumber ?? ""), "taxNumber", "15 digits, starting and ending with 3");
    need(b.idNumber, "idNumber", "required for Saudi books");
    need(b.address.country === "SA", "address", "must be in Saudi Arabia");
    need(!b.addressAr || b.addressAr.country === "SA", "addressAr", "must be in Saudi Arabia");
  }
  if (issues.length) throw new ValidationError(issues);
}

/** Indian books need other accounts, and books created now could not be changed later. Remove with FIN-5b. */
function refuseIndia(country: string | undefined): void {
  if (country === "IN") throw invalid("country", "Indian books are not available yet. They follow in one of the next steps.");
}

/** In the order of migration 0025. One is always free, because only three can be taken. */
const DEBIT_NOTE_PREFIXES = ["DN", "DBN", "DEB", "DNT"];

const plain = { inclusive: false, compound: false, reverseCharge: false };
const SAUDI_TAX_RATES: Parameters<typeof ensureTaxRate>[1][] = [
  { name: "VAT 15%", rateBps: 1500, category: "standard", ...plain },
  { name: "Export of goods 0%", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-32", ...plain },
  { name: "Export of services 0%", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-33", ...plain },
];
async function ensureSaudiTaxRates(write: Parameters<typeof ensureTaxRate>[0]): Promise<void> {
  await ensureStandardCategory(write); // first, so that an old "VAT 15%" counts as existing
  for (const rate of SAUDI_TAX_RATES) await ensureTaxRate(write, rate);
}

/** Creates settings, accounts and (Saudi Arabia) tax rates. Currency and financial year are the books' own copy from here on. */
export const setupBooks = financeMutation({
  name: "finance.books.setup",
  permission: MANAGE,
  input: setupBooksInput,
  run: async ({ tx, ctx, input, audit, auditMany, emit }): Promise<Books> => {
    refuseIndia(input.country);
    // tenants has no RLS: always filter by id.
    const [org] = await tx
      .select({ baseCurrency: tenants.baseCurrency, fiscalYearStartMonth: tenants.fiscalYearStartMonth })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId));
    if (!org) throw new NotFoundError("organization");
    const taken = [input.invoicePrefix, input.creditNotePrefix, input.quotePrefix];
    const debitNotePrefix = input.debitNotePrefix ?? DEBIT_NOTE_PREFIXES.find((p) => !taken.includes(p))!;
    const values = { ...input, ...org, debitNotePrefix };
    assertBooks(values);
    // A second call at the same moment waits here for the first one.
    const [books] = await tx
      .insert(financeSettings)
      .values({ tenantId: ctx.tenantId, ...values })
      .onConflictDoNothing({ target: financeSettings.tenantId })
      .returning();
    if (!books) throw new ConflictError("books_exist");
    audit({ action: "books.created", entityType: "finance_settings", entityId: books.id, after: books });
    emit(FINANCE_BOOKS_CREATED, { tenantId: ctx.tenantId });
    const accounts = await tx.insert(ledgerAccounts).values(DEFAULT_ACCOUNTS.map((a) => ({ tenantId: ctx.tenantId, ...a }))).returning();
    auditMany(accounts.map((after) => ({ action: "ledger_account.created", entityType: "ledger_account", entityId: after.id, after })));
    if (books.country === "SA") await ensureSaudiTaxRates({ tx, ctx, audit, emit });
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
    const patch = defined(input);
    refuseIndia(patch.country);
    if (!Object.keys(patch).length) return before;
    assertBooks({ ...before, ...patch });
    const [after] = await tx.update(financeSettings).set({ ...patch, updatedAt: new Date() }).where(eq(financeSettings.id, before.id)).returning();
    audit({ action: "books.updated", entityType: "finance_settings", entityId: before.id, before, after });
    emit(FINANCE_BOOKS_UPDATED, { tenantId: ctx.tenantId, changed: Object.keys(patch) });
    if (after!.country === "SA" && before.country !== "SA") await ensureSaudiTaxRates({ tx, ctx, audit, emit });
    return after!;
  },
});
