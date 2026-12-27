import { and, eq } from "drizzle-orm";
import { financeSettings, ledgerAccounts, taxRates } from "@orbit/db";
import { ConflictError, NotFoundError, ValidationError, withTenant } from "@orbit/core";
import { archiveTaxRate, createTaxRate, listTaxRates, updateOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getBooks, listAccounts, setupBooks, updateBooks } from "../src/service";
import { audits, events, GERMAN, newBooks, newOrg, SAUDI, startEnv, stopEnv, type Env } from "./helpers";

const U = "fin-books";
let env: Env;
beforeAll(async () => {
  env = await startEnv(U);
});
afterAll(() => stopEnv(env));

const plain = { inclusive: false, compound: false, reverseCharge: false };
const issuePaths = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  return (e as ValidationError).issues.map((i) => i.path.join("."));
};

describe("setupBooks", () => {
  it("copies currency and financial year, creates the thirteen accounts, audits and emits", async () => {
    const ctx = await newOrg(U, { fiscalYearStartMonth: 4 });
    expect(await getBooks(ctx, {})).toBeNull();
    const books = await setupBooks(ctx, GERMAN);
    expect(books).toMatchObject({
      baseCurrency: "EUR",
      fiscalYearStartMonth: 4,
      lockDate: null,
      paymentTermsDays: 30,
      invoicePrefix: "INV",
      creditNotePrefix: "CN",
      quotePrefix: "QT",
    });
    const accounts = await listAccounts(ctx, {});
    expect(accounts.map((a) => a.code)).toEqual(["1000", "1010", "1100", "1200", "2100", "2200", "3000", "3100", "3900", "4000", "5000", "6000", "6900"]);
    expect(accounts.every((a) => a.nameAr && /^[\p{Script=Arabic} ]+$/u.test(a.nameAr))).toBe(true);
    expect(accounts.filter((a) => a.isPaymentAccount).map((a) => a.code)).toEqual(["1000", "1010"]);
    expect(await audits(ctx, "books.created")).toHaveLength(1);
    expect(await audits(ctx, "ledger_account.created")).toHaveLength(13);
    expect(await events(ctx)).toContain("finance.books.created");
    // tax rates are created for Saudi books only
    expect(await listTaxRates(ctx, {})).toEqual([]);
  });

  it("refuses a second call, and later changes of the organization leave the books unchanged", async () => {
    const ctx = await newBooks(U, { fiscalYearStartMonth: 4 });
    await updateOrganization(ctx, { baseCurrency: "USD", fiscalYearStartMonth: 1 });
    await expect(setupBooks(ctx, GERMAN)).rejects.toThrow(new ConflictError("books_exist"));
    expect(await getBooks(ctx, {})).toMatchObject({ baseCurrency: "EUR", fiscalYearStartMonth: 4 });
  });

  it("two calls at once: one succeeds, the other gets books_exist", async () => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    const r = await Promise.allSettled([setupBooks(ctx, SAUDI), setupBooks(ctx, SAUDI)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const lost = r.find((x) => x.status === "rejected")!;
    expect(lost.reason).toBeInstanceOf(ConflictError);
    expect(lost.reason.message).toBe("books_exist");
    expect(await listAccounts(ctx, {})).toHaveLength(13);
    expect(await listTaxRates(ctx, {})).toHaveLength(3);
  });

  it("names equal prefixes and incomplete addresses instead of a database error", async () => {
    const ctx = await newOrg(U);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, invoicePrefix: "QT" }))).toEqual(["quotePrefix"]);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, creditNotePrefix: "INV" }))).toEqual(["creditNotePrefix"]);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, invoicePrefix: "TOOLONG" }))).toEqual(["invoicePrefix"]);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, country: "XX" }))).toEqual(["country"]);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, address: { street: "A", city: "B", country: "SA" } }))).toEqual([
      "address.building_no",
      "address.district",
      "address.postal_code",
    ]);
    expect(await getBooks(ctx, {})).toBeNull();
  });
});

describe("Saudi books", () => {
  it("creates the three tax rates", async () => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    await setupBooks(ctx, SAUDI);
    expect(await listTaxRates(ctx, {})).toMatchObject([
      { name: "Export of goods 0%", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-32", ...plain },
      { name: "Export of services 0%", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-33", ...plain },
      { name: "VAT 15%", rateBps: 1500, category: "standard", exemptionCode: null, ...plain },
    ]);
    expect(await audits(ctx, "tax_rate.created")).toHaveLength(3);
  });

  it("keeps a matching rate, but not an archived one or one with another flag", async () => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    await createTaxRate(ctx, { name: "Our VAT", rateBps: 1500, ...plain });
    await createTaxRate(ctx, { name: "Goods abroad", rateBps: 0, ...plain, reverseCharge: true, category: "zero", exemptionCode: "VATEX-SA-32" });
    const old = await createTaxRate(ctx, { name: "Services abroad", rateBps: 0, ...plain, category: "zero", exemptionCode: "VATEX-SA-33" });
    await archiveTaxRate(ctx, { id: old.id });
    await setupBooks(ctx, SAUDI);
    expect((await listTaxRates(ctx, {})).map((r) => r.name)).toEqual(["Export of goods 0%", "Export of services 0%", "Goods abroad", "Our VAT"]);
  });

  it("a different rate with the name of ours is a conflict, and nothing stays behind", async () => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    await createTaxRate(ctx, { name: "Export of services 0%", rateBps: 0, ...plain });
    await expect(setupBooks(ctx, SAUDI)).rejects.toThrow(new ConflictError("tax_rate_name_taken"));
    // VAT 15% and the export of goods were already created in the same transaction
    expect((await listTaxRates(ctx, { includeArchived: true })).map((r) => r.name)).toEqual(["Export of services 0%"]);
    expect(await getBooks(ctx, {})).toBeNull();
    expect(await listAccounts(ctx, {})).toEqual([]);
  });

  it("refuses another currency, missing details and a wrong tax number", async () => {
    const eur = await newOrg(U);
    expect(await issuePaths(setupBooks(eur, SAUDI))).toEqual(["country"]);
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    expect(await issuePaths(setupBooks(ctx, { ...SAUDI, legalNameAr: undefined }))).toEqual(["legalNameAr"]);
    expect(await issuePaths(setupBooks(ctx, { ...SAUDI, legalNameAr: "  " }))).toEqual(["legalNameAr"]);
    expect(await issuePaths(setupBooks(ctx, { ...SAUDI, taxNumber: undefined }))).toEqual(["taxNumber"]);
    expect(await issuePaths(setupBooks(ctx, { ...SAUDI, taxNumber: "123456789012345" }))).toEqual(["taxNumber"]);
    expect(await issuePaths(setupBooks(ctx, { ...SAUDI, addressAr: undefined, idNumber: undefined }))).toEqual(["addressAr", "idNumber"]);
    // an address abroad would skip the check of the address parts
    expect(await issuePaths(setupBooks(ctx, { ...SAUDI, address: GERMAN.address }))).toEqual(["address"]);
    expect(await getBooks(ctx, {})).toBeNull();
  });
});

describe("updateBooks", () => {
  it("changes only what is given, with audit and event", async () => {
    const ctx = await newBooks(U);
    const before = (await getBooks(ctx, {}))!;
    const after = await updateBooks(ctx, { lockDate: "2026-12-31", invoicePrefix: "R" });
    expect(after).toEqual({ ...before, lockDate: "2026-12-31", invoicePrefix: "R", updatedAt: after.updatedAt });
    expect((await updateBooks(ctx, { lockDate: null })).lockDate).toBeNull();
    const [a] = await audits(ctx, "books.updated");
    expect(a).toMatchObject({ entityType: "finance_settings", before: { invoicePrefix: "INV" }, after: { invoicePrefix: "R" } });
    expect(await events(ctx)).toContain("finance.books.updated");
  });

  it("checks the result: prefixes, dates and the Saudi rules", async () => {
    const ctx = await newBooks(U);
    expect(await issuePaths(updateBooks(ctx, { quotePrefix: "INV" }))).toEqual(["quotePrefix"]);
    expect(await issuePaths(updateBooks(ctx, { lockDate: "2026-02-30" }))).toEqual(["lockDate"]);
    expect(await issuePaths(updateBooks(ctx, { country: "SA" }))).toEqual(["country", "legalNameAr", "addressAr", "taxNumber", "idNumber", "address"]);
    const saudi = await newOrg(U, { baseCurrency: "SAR" });
    await setupBooks(saudi, SAUDI);
    expect(await issuePaths(updateBooks(saudi, { taxNumber: null }))).toEqual(["taxNumber"]);
  });

  it("books that become Saudi get the tax rates", async () => {
    const ctx = await newBooks(U, { baseCurrency: "SAR" });
    await updateBooks(ctx, SAUDI);
    expect(await listTaxRates(ctx, {})).toHaveLength(3);
  });

  it("needs books", async () => {
    const ctx = await newOrg(U);
    await expect(updateBooks(ctx, { invoicePrefix: "R" })).rejects.toThrow(new NotFoundError("books"));
  });
});

it("books of one tenant are invisible to another", async () => {
  const a = await newBooks(U);
  const b = await newOrg(U);
  expect(await getBooks(b, {})).toBeNull();
  expect(await listAccounts(b, {})).toEqual([]);
  const seen = await withTenant(b.tenantId, async (tx) => [
    await tx.select().from(financeSettings).where(eq(financeSettings.tenantId, a.tenantId)),
    await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.tenantId, a.tenantId)),
    await tx.select().from(taxRates).where(and(eq(taxRates.tenantId, a.tenantId))),
  ]);
  expect(seen).toEqual([[], [], []]);
});
