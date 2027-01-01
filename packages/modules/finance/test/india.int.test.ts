import { financeSettings } from "@orbit/db";
import { ConflictError, ForbiddenError, ValidationError, type RequestContext } from "@orbit/core";
import { createTaxRate, listTaxRates, updateOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getBooks, listAccounts, setupBooks, updateBooks } from "../src/service";
import { addNumbered, audits, GERMAN, INDIAN, newBooks, newOrg, numbered, openTx, SAUDI, startEnv, stopEnv, untilBlocked, type Env } from "./helpers";

const U = "fin-india";
const GSTIN_27 = "27ABCDE1234F1Z0";
let env: Env;
beforeAll(async () => {
  env = await startEnv(U);
});
afterAll(() => stopEnv(env));

const plain = { inclusive: false, compound: false, reverseCharge: false };
const indianOrg = () => newOrg(U, { baseCurrency: "INR", fiscalYearStartMonth: 4 });
const UNREGISTERED = { ...INDIAN, taxNumber: null, notRegistered: true, einvoiceRequired: undefined };
async function indianBooks(input: object = INDIAN): Promise<RequestContext> {
  const ctx = await indianOrg();
  await setupBooks(ctx, input);
  return ctx;
}
/** "path: message" of every refused field. */
const issues = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  return (e as ValidationError).issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};

describe("setup of Indian books", () => {
  it("creates the accounts and rates of India", async () => {
    const ctx = await indianBooks();
    expect(await getBooks(ctx, {})).toMatchObject({ country: "IN", baseCurrency: "INR", fiscalYearStartMonth: 4, taxNumber: INDIAN.taxNumber, address: { state: "29", postal_code: "560001" }, einvoiceRequired: false });
    const accounts = await listAccounts(ctx, {});
    expect(accounts.map((a) => [a.code, a.name, a.type, a.systemKey])).toEqual([
      ["1000", "Bank", "asset", null],
      ["1010", "Cash", "asset", null],
      ["1100", "Accounts receivable", "asset", "receivable"],
      ["1210", "Input CGST", "asset", "gst_input_cgst"],
      ["1220", "Input SGST/UTGST", "asset", "gst_input_sgst"],
      ["1230", "Input IGST", "asset", "gst_input_igst"],
      ["1300", "TDS receivable", "asset", "tds_receivable"],
      ["2110", "Output CGST", "liability", "gst_output_cgst"],
      ["2120", "Output SGST/UTGST", "liability", "gst_output_sgst"],
      ["2130", "Output IGST", "liability", "gst_output_igst"],
      ["3000", "Capital", "equity", null],
      ["3100", "Retained earnings", "equity", "retained_earnings"],
      ["3900", "Opening balance", "equity", "opening_balance"],
      ["4000", "Sales", "income", null],
      ["5000", "Cost of sales", "expense", null],
      ["6000", "General expenses", "expense", null],
      ["6900", "Rounding differences", "expense", "rounding"],
    ]);
    expect(accounts.filter((a) => a.isPaymentAccount).map((a) => a.code)).toEqual(["1000", "1010", "1300"]);
    expect(accounts.every((a) => a.nameAr === null)).toBe(true);
    const rates = await listTaxRates(ctx, {});
    expect(rates.map((r) => [r.name, r.rateBps, r.category, r.exemptionCode])).toEqual([
      ["Exempt", 0, "exempt", null],
      ["Export or SEZ under LUT", 0, "zero", "LUT"],
      ["GST 18%", 1800, "standard", null],
      ["GST 40%", 4000, "standard", null],
      ["GST 5%", 500, "standard", null],
      ["Nil rated", 0, "zero", null],
    ]);
    expect(rates).toMatchObject(rates.map(() => plain));
    expect(await audits(ctx, "tax_rate.created")).toHaveLength(6);
  });

  it("uses an existing rate that matches", async () => {
    const ctx = await indianOrg();
    await createTaxRate(ctx, { name: "Our GST", rateBps: 1800, ...plain });
    await createTaxRate(ctx, { name: "Books and milk", rateBps: 0, category: "exempt", ...plain });
    await setupBooks(ctx, INDIAN);
    expect((await listTaxRates(ctx, {})).map((r) => r.name)).toEqual(["Books and milk", "Export or SEZ under LUT", "GST 40%", "GST 5%", "Nil rated", "Our GST"]);
  });

  it("leaves nothing behind when a rate fails", async () => {
    const ctx = await indianOrg();
    await createTaxRate(ctx, { name: "Exempt", rateBps: 1200, ...plain });
    await expect(setupBooks(ctx, INDIAN)).rejects.toThrow(new ConflictError("tax_rate_name_taken"));
    expect((await listTaxRates(ctx, { includeArchived: true })).map((r) => r.name)).toEqual(["Exempt"]);
    expect(await getBooks(ctx, {})).toBeNull();
    expect(await listAccounts(ctx, {})).toEqual([]);
    const limited = { ...ctx, grants: [{ permission: "finance.books.manage", scope: "all" } as const] };
    await expect(setupBooks(limited, INDIAN)).rejects.toThrow(new ForbiddenError("org.tax.manage"));
    expect(await getBooks(ctx, {})).toBeNull();
  });

  it("refuses another currency and a financial year that does not start in April", async () => {
    expect(await issues(setupBooks(await newOrg(U, { fiscalYearStartMonth: 4 }), INDIAN))).toEqual(["country: Indian books need INR as the currency of the organization"]);
    const ctx = await newOrg(U, { baseCurrency: "INR", fiscalYearStartMonth: 1 });
    expect(await issues(setupBooks(ctx, INDIAN))).toEqual(["country: Indian books need a financial year that starts in April"]);
    expect(await getBooks(ctx, {})).toBeNull();
    await updateOrganization(ctx, { fiscalYearStartMonth: 4 });
    await setupBooks(ctx, INDIAN);
  });

  it.each([
    ["a wrong check character", { taxNumber: "29ABCDE1234F1ZX" }, ["taxNumber: 15 digits and capital letters with a valid check character"]],
    ["small letters", { taxNumber: INDIAN.taxNumber.toLowerCase() }, ["taxNumber: 15 digits and capital letters with a valid check character"]],
    ["a GSTIN of another State", { taxNumber: GSTIN_27 }, ["taxNumber: belongs to another State than the address"]],
    ["neither GSTIN nor the statement", { taxNumber: " " }, ["taxNumber: a GSTIN, or the statement that the company is not registered"]],
    ["both GSTIN and the statement", { notRegistered: true }, ["taxNumber: a company that is not registered has no GSTIN"]],
    ["no answer on e-invoices", { einvoiceRequired: undefined }, ["einvoiceRequired: must be answered"]],
    ["e-invoices without a GSTIN", { taxNumber: null, notRegistered: true, einvoiceRequired: true }, ["einvoiceRequired: only a company with a GSTIN issues e-invoices"]],
    ["a PIN code of 5 digits", { address: { ...INDIAN.address, postal_code: "56000" } }, ["address.postal_code: a PIN code of 6 digits"]],
    ["no State and no PIN code", { address: { ...INDIAN.address, state: "", postal_code: undefined } }, ["address.state: the GST code of a State", "address.postal_code: a PIN code of 6 digits"]],
    ["an unknown State", { address: { ...INDIAN.address, state: "28" } }, ["address.state: the GST code of a State"]],
    ["the code for abroad as State", { address: { ...INDIAN.address, state: "96" } }, ["address.state: the GST code of a State"]],
    ["an address abroad", { address: GERMAN.address }, ["address: must be in India", "taxNumber: belongs to another State than the address"]],
  ])("refuses %s", async (_, change, expected) => {
    const ctx = await indianOrg();
    expect(await issues(setupBooks(ctx, { ...INDIAN, ...change }))).toEqual(expected);
    expect(await getBooks(ctx, {})).toBeNull();
  });

  it("accepts a company without GSTIN that says so", async () => {
    const ctx = await indianBooks(UNREGISTERED);
    expect(await getBooks(ctx, {})).toMatchObject({ taxNumber: null, einvoiceRequired: false });
    expect(await updateBooks(ctx, { legalName: "New name" })).toMatchObject({ legalName: "New name", taxNumber: null });
  });
});

describe("changes of Indian books", () => {
  it("cannot change the country to or from India", async () => {
    const indian = await indianBooks();
    const other = await newBooks(U, { baseCurrency: "INR", fiscalYearStartMonth: 4 });
    for (const [ctx, input] of [[indian, GERMAN], [indian, SAUDI], [indian, { country: "DE" }], [other, INDIAN], [other, { country: "IN" }]] as const) {
      await expect(updateBooks(ctx, input)).rejects.toMatchObject({ code: "conflict", message: "country_fixed", fields: ["country"] });
    }
    expect((await getBooks(indian, {}))!.country).toBe("IN");
    expect((await getBooks(other, {}))!.country).toBe("DE");
    expect((await updateBooks(other, { ...GERMAN, country: "FR", address: { ...GERMAN.address, country: "FR" } })).country).toBe("FR");
  });

  it("before the first issued document GSTIN and State can change, also with a draft and a sent quote", async () => {
    const ctx = await indianBooks();
    await numbered(ctx, "quote", "QT-2026-0001");
    expect(await issues(updateBooks(ctx, { taxNumber: GSTIN_27 }))).toEqual(["taxNumber: belongs to another State than the address"]);
    expect(await issues(updateBooks(ctx, { taxNumber: null }))).toEqual(["taxNumber: a GSTIN, or the statement that the company is not registered"]);
    expect(await updateBooks(ctx, { taxNumber: GSTIN_27, address: { ...INDIAN.address, state: "27" }, einvoiceRequired: true })).toMatchObject({ taxNumber: GSTIN_27, einvoiceRequired: true });
    expect(await issues(updateBooks(ctx, { taxNumber: null, notRegistered: true }))).toEqual(["einvoiceRequired: only a company with a GSTIN issues e-invoices"]);
    expect(await updateBooks(ctx, { taxNumber: null, notRegistered: true, einvoiceRequired: false })).toMatchObject({ taxNumber: null });
    expect(await issues(updateBooks(ctx, { einvoiceRequired: true }))).toEqual(["einvoiceRequired: only a company with a GSTIN issues e-invoices"]);
    const [last] = (await audits(ctx, "books.updated")).slice(-1);
    expect(last!.after).not.toHaveProperty("notRegistered");
  });

  it("after it the GSTIN and its State cannot change, everything else can", async () => {
    const ctx = await indianBooks();
    await numbered(ctx, "invoice", "INV-2026-0001");
    const refused = (fields: string[]) => ({ code: "conflict", message: "registration_fixed", fields });
    const moved = { ...INDIAN.address, state: "27" };
    await expect(updateBooks(ctx, { taxNumber: GSTIN_27, address: moved })).rejects.toMatchObject(refused(["taxNumber", "address.state"]));
    await expect(updateBooks(ctx, { address: moved })).rejects.toMatchObject(refused(["address.state"]));
    await expect(updateBooks(ctx, { taxNumber: "29ABCDE1234F2ZV" })).rejects.toMatchObject(refused(["taxNumber"]));
    await expect(updateBooks(ctx, { taxNumber: null, notRegistered: true })).rejects.toMatchObject(refused(["taxNumber"]));
    const street = { ...INDIAN.address, street: "2 Church Street", postal_code: "560025" };
    expect(await updateBooks(ctx, { address: street, taxNumber: INDIAN.taxNumber, einvoiceRequired: true, phone: "080 1234 5678" })).toMatchObject({ address: street, einvoiceRequired: true });
  });

  it("after it a company without GSTIN can still add its first one, but not move to another State", async () => {
    const ctx = await indianBooks(UNREGISTERED);
    await numbered(ctx, "invoice", "INV-2026-0001");
    await expect(updateBooks(ctx, { taxNumber: GSTIN_27, address: { ...INDIAN.address, state: "27" } })).rejects.toMatchObject({ message: "registration_fixed", fields: ["address.state"] });
    // The saved "no" is only the default: nobody was asked before.
    expect(await issues(updateBooks(ctx, { taxNumber: INDIAN.taxNumber, notRegistered: false }))).toEqual(["einvoiceRequired: must be answered"]);
    expect((await getBooks(ctx, {}))!.taxNumber).toBeNull();
    expect(await updateBooks(ctx, { taxNumber: INDIAN.taxNumber, notRegistered: false, einvoiceRequired: false })).toMatchObject({ taxNumber: INDIAN.taxNumber, einvoiceRequired: false });
    await expect(updateBooks(ctx, { taxNumber: "29ABCDE1234F2ZV" })).rejects.toMatchObject({ code: "conflict", message: "registration_fixed" });
  });

  it("a document that is being issued cannot slip in between check and change", async () => {
    const ctx = await indianBooks();
    const issuing = await openTx(ctx, async (tx) => {
      await tx.select().from(financeSettings).for("share"); // as issuing does
      return addNumbered(tx, ctx, "invoice", "INV-2026-0001");
    });
    const refused = expect(updateBooks(ctx, { taxNumber: "29ABCDE1234F2ZV" })).rejects.toMatchObject({ code: "conflict", message: "registration_fixed" });
    await untilBlocked(env);
    await issuing.finish("commit");
    await refused;
    expect((await getBooks(ctx, {}))!.taxNumber).toBe(INDIAN.taxNumber);
  });
});
