import { and, eq } from "drizzle-orm";
import { financeSettings, ledgerAccounts, taxRates } from "@orbit/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { archiveTaxRate, createTaxRate, ensureStandardCategory, ensureTaxRate, listTaxRates, updateOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getBooks, listAccounts, setupBooks, updateBooks } from "../src/service";
import { addNumbered, audits, events, GERMAN, newBooks, newOrg, numbered, openTx, SAUDI, startEnv, stopEnv, untilBlocked, type Env } from "./helpers";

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
      debitNotePrefix: "DN",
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

  it.each([
    [{ creditNotePrefix: "DN" }, "DBN"],
    [{ invoicePrefix: "DBN", creditNotePrefix: "DN", quotePrefix: "DEB", debitNotePrefix: " " }, "DNT"],
    [{ debitNotePrefix: "NOTE" }, "NOTE"],
  ])("setup with %j uses the debit note prefix %s", async (prefixes, expected) => {
    expect((await setupBooks(await newOrg(U), { ...GERMAN, ...prefixes })).debitNotePrefix).toBe(expected);
  });

  it("names equal prefixes and incomplete addresses instead of a database error", async () => {
    const ctx = await newOrg(U);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, invoicePrefix: "QT" }))).toEqual(["quotePrefix"]);
    expect(await issuePaths(setupBooks(ctx, { ...GERMAN, creditNotePrefix: "INV" }))).toEqual(["creditNotePrefix"]);
    for (const debitNotePrefix of ["INV", "CN", "QT", "TOOLONG", "dn"]) {
      expect(await issuePaths(setupBooks(ctx, { ...GERMAN, debitNotePrefix })), debitNotePrefix).toEqual(["debitNotePrefix"]);
    }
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

  // Rates made before migration 0024 have no category.
  const forget = (ctx: RequestContext, id: string) =>
    withTenant(ctx.tenantId, (tx) => tx.update(taxRates).set({ category: null }).where(eq(taxRates.id, id)));

  it.each(["setup", "change of the country"])("%s makes old rates above 0 % standard, and an old VAT 15% counts as existing", async (how) => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    if (how !== "setup") await setupBooks(ctx, GERMAN);
    const vat = await createTaxRate(ctx, { name: "VAT 15%", rateBps: 1500, ...plain });
    const five = await createTaxRate(ctx, { name: "Old 5%", rateBps: 500, ...plain });
    await archiveTaxRate(ctx, { id: five.id });
    const zero = await createTaxRate(ctx, { name: "Old 0%", rateBps: 0, ...plain });
    for (const r of [vat, five]) await forget(ctx, r.id);
    await (how === "setup" ? setupBooks(ctx, SAUDI) : updateBooks(ctx, SAUDI));
    const rates = await listTaxRates(ctx, { includeArchived: true });
    expect(rates.map((r) => [r.name, r.category])).toEqual([
      ["Export of goods 0%", "zero"],
      ["Export of services 0%", "zero"],
      ["Old 0%", null],
      ["Old 5%", "standard"],
      ["VAT 15%", "standard"],
    ]);
    const changes = await audits(ctx, "tax_rate.updated");
    expect(changes.map((a) => a.entityId).sort()).toEqual([vat.id, five.id].sort());
    expect(changes).toMatchObject([1, 2].map(() => ({ entityType: "tax_rate", before: { category: null }, after: { category: "standard" } })));
    expect((await events(ctx)).filter((e) => e === "org.tax_rate.updated")).toHaveLength(2);
    expect(changes.some((a) => a.entityId === zero.id)).toBe(false);
  });

  it("an old rate named VAT 15% with another percentage is a conflict, and keeps its empty category", async () => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    const r = await createTaxRate(ctx, { name: "VAT 15%", rateBps: 500, ...plain });
    await forget(ctx, r.id);
    await expect(setupBooks(ctx, SAUDI)).rejects.toThrow(new ConflictError("tax_rate_name_taken"));
    expect(await listTaxRates(ctx, {})).toMatchObject([{ id: r.id, category: null }]);
  });

  it("needs the right to manage tax rates: a role with only finance.books.manage is refused and writes nothing", async () => {
    const ctx = await newOrg(U, { baseCurrency: "SAR" });
    const old = await createTaxRate(ctx, { name: "VAT 15%", rateBps: 1500, ...plain });
    await forget(ctx, old.id);
    const books = { permission: "finance.books.manage", scope: "all" } as const;
    const unchanged = async () => {
      expect(await listTaxRates(ctx, {})).toMatchObject([{ id: old.id, category: null }]);
      expect(await audits(ctx, "tax_rate.updated")).toEqual([]);
    };
    for (const grants of [[books], [books, { permission: "org.tax.manage", scope: "own" } as const]]) {
      await expect(setupBooks({ ...ctx, grants }, SAUDI)).rejects.toThrow(new ForbiddenError("org.tax.manage"));
    }
    expect(await getBooks(ctx, {})).toBeNull();
    await unchanged();
    // books of another country create no tax rates
    const limited = { ...ctx, grants: [books] };
    await setupBooks(limited, GERMAN);
    await expect(updateBooks(limited, SAUDI)).rejects.toThrow(new ForbiddenError("org.tax.manage"));
    expect((await getBooks(ctx, {}))!.country).toBe("DE");
    await unchanged();
    // every step checks for itself, also when another module calls it
    const direct = (fn: typeof ensureStandardCategory) => withTenant(ctx.tenantId, (tx) => fn({ tx, ctx: limited, audit: () => {}, emit: () => {} }));
    await expect(direct(ensureStandardCategory)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(direct(async (w) => void (await ensureTaxRate(w, { name: "x", rateBps: 0, ...plain })))).rejects.toBeInstanceOf(ForbiddenError);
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
    for (const debitNotePrefix of ["INV", ""]) expect(await issuePaths(updateBooks(ctx, { debitNotePrefix }))).toEqual(["debitNotePrefix"]);
    expect(await issuePaths(updateBooks(ctx, { lockDate: "2026-02-30" }))).toEqual(["lockDate"]);
    expect(await issuePaths(updateBooks(ctx, { country: "SA" }))).toEqual(["country", "legalNameAr", "addressAr", "taxNumber", "idNumber", "address"]);
    const saudi = await newOrg(U, { baseCurrency: "SAR" });
    await setupBooks(saudi, SAUDI);
    expect(await issuePaths(updateBooks(saudi, { taxNumber: null }))).toEqual(["taxNumber"]);
  });

  it("Indian books are refused at the country, on setup and on a change of the country", async () => {
    const indian = { ...GERMAN, country: "IN", address: { ...GERMAN.address, country: "IN" } };
    const refused = { issues: [{ path: ["country"], message: "Indian books are not available yet. They follow in one of the next steps." }] };
    const empty = await newOrg(U, { baseCurrency: "INR" });
    expect(await issuePaths(setupBooks(empty, indian))).toEqual(["country"]);
    await expect(setupBooks(empty, indian)).rejects.toMatchObject(refused);
    expect(await getBooks(empty, {})).toBeNull();
    const ctx = await newBooks(U);
    expect(await issuePaths(updateBooks(ctx, { country: "IN" }))).toEqual(["country"]);
    await expect(updateBooks(ctx, indian)).rejects.toMatchObject(refused);
    expect((await getBooks(ctx, {}))!.country).toBe("DE");
  });

  it("two changes at once that only conflict together: the second sees the first and is refused", async () => {
    const ctx = await newBooks(U, { baseCurrency: "SAR" });
    await updateBooks(ctx, { ...SAUDI, country: "DE" });
    // Holds the row until both wait: without FOR UPDATE both would have checked the old row by then, and both would succeed.
    const holder = await openTx(ctx, (tx) => tx.select().from(financeSettings).for("update"));
    const both = Promise.allSettled([updateBooks(ctx, { country: "SA" }), updateBooks(ctx, { taxNumber: null })]);
    await untilBlocked(env, 2);
    await holder.finish("commit");
    const r = await both;
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(r.find((x) => x.status === "rejected")!.reason).toBeInstanceOf(ValidationError);
  });

  it("books that become Saudi get the tax rates", async () => {
    const ctx = await newBooks(U, { baseCurrency: "SAR" });
    await updateBooks(ctx, SAUDI);
    expect(await listTaxRates(ctx, {})).toHaveLength(3);
  });

  it("refuses a prefix that another type used in a document with a number, and names its field", async () => {
    const ctx = await newBooks(U);
    const invoice = await numbered(ctx, "invoice", "INV-2026-0001");
    await numbered(ctx, "credit_note", "CN-2026-0001", invoice);
    await numbered(ctx, "quote", "QT-2026-0001"); // sent
    await updateBooks(ctx, { invoicePrefix: "R", creditNotePrefix: "C", quotePrefix: "Q" });
    const refused = (fields: string[]) => ({ code: "conflict", message: "prefix_used", fields });
    await expect(updateBooks(ctx, { quotePrefix: "INV" })).rejects.toMatchObject(refused(["quotePrefix"]));
    await expect(updateBooks(ctx, { invoicePrefix: "QT" })).rejects.toMatchObject(refused(["invoicePrefix"]));
    await expect(updateBooks(ctx, { debitNotePrefix: "CN", creditNotePrefix: "INV", quotePrefix: "NEW" })).rejects.toMatchObject(refused(["creditNotePrefix", "debitNotePrefix"]));
    // not used by any document, only a longer one is; and a type may return to its own
    expect(await updateBooks(ctx, { quotePrefix: "IN", invoicePrefix: "INV", creditNotePrefix: "CN" })).toMatchObject({ quotePrefix: "IN", invoicePrefix: "INV", creditNotePrefix: "CN" });
    // documents of another tenant do not count
    expect((await updateBooks(await newBooks(U), { invoicePrefix: "R", quotePrefix: "INV" })).quotePrefix).toBe("INV");
  });

  it("sees a number that is given at the same moment", async () => {
    const ctx = await newBooks(U);
    await updateBooks(ctx, { invoicePrefix: "R" });
    const issuing = await openTx(ctx, async (tx) => {
      await tx.select().from(financeSettings).for("share");
      return addNumbered(tx, ctx, "invoice", "R-2026-0001");
    });
    const change = updateBooks(ctx, { invoicePrefix: "INV", quotePrefix: "R" });
    const refused = expect(change).rejects.toMatchObject({ code: "conflict", message: "prefix_used" });
    await untilBlocked(env);
    await issuing.finish("commit");
    await refused;
  });

  it("saves phone and email, and refuses a State outside India", async () => {
    const ctx = await newOrg(U);
    expect(await setupBooks(ctx, { ...GERMAN, phone: " +49 30 1234 ", email: " Billing@Example.com " })).toMatchObject({ phone: "+49 30 1234", email: "billing@example.com", einvoiceRequired: false });
    expect(await issuePaths(updateBooks(ctx, { email: "billing@" }))).toEqual(["email"]);
    expect(await updateBooks(ctx, { phone: " ", email: null })).toMatchObject({ phone: null, email: null });
    expect(await issuePaths(updateBooks(ctx, { address: { ...GERMAN.address, state: "29" } }))).toEqual(["address.state"]);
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
