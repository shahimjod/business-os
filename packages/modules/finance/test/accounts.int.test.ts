import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as service from "../src/service";
import { archiveAccount, createAccount, listAccounts, updateAccount } from "../src/service";
import { audits, events, GERMAN, mk, newBooks, newOrg, startEnv, stopEnv, withFinanceScope, type Env } from "./helpers";

const U = "fin-accounts";
let env: Env;
let ctx: RequestContext;
beforeAll(async () => {
  env = await startEnv(U);
  ctx = await newBooks(U);
});
afterAll(() => stopEnv(env));

const byCode = async (code: string) => (await listAccounts(ctx, {})).find((a) => a.code === code)!;

describe("accounts", () => {
  it("create, update and archive, with audit and events", async () => {
    const a = await createAccount(ctx, { code: "4100", name: "Services", type: "income" });
    expect(a).toMatchObject({ code: "4100", nameAr: null, systemKey: null, isPaymentAccount: false, archivedAt: null });
    const u = await updateAccount(ctx, { id: a.id, nameAr: "الخدمات" });
    expect(u).toMatchObject({ code: "4100", name: "Services", nameAr: "الخدمات" });
    expect((await archiveAccount(ctx, { id: a.id })).archivedAt).toBeInstanceOf(Date);
    // still listed, otherwise the balances would not add up to 0
    expect((await byCode("4100")).archivedAt).toBeInstanceOf(Date);
    await expect(archiveAccount(ctx, { id: a.id })).rejects.toThrow(new ConflictError("archived"));
    await expect(updateAccount(ctx, { id: a.id, name: "x" })).rejects.toThrow(new ConflictError("archived"));
    for (const action of ["created", "updated", "archived"]) {
      expect((await audits(ctx, `ledger_account.${action}`)).filter((x) => x.entityId === a.id)).toHaveLength(1);
      expect(await events(ctx)).toContain(`finance.account.${action}`);
    }
  });

  it("a code is used once, also at the same moment", async () => {
    await expect(createAccount(ctx, { code: "1000", name: "Other", type: "asset" })).rejects.toThrow(new ConflictError("account_code_taken"));
    await expect(updateAccount(ctx, { id: (await byCode("1010")).id, code: "1000" })).rejects.toThrow(new ConflictError("account_code_taken"));
    const r = await Promise.allSettled([1, 2].map(() => createAccount(ctx, { code: "7000", name: "Twin", type: "expense" })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.find((x) => x.status === "rejected")!.reason).toEqual(new ConflictError("account_code_taken"));
  });

  it("only an asset can be a payment account, and type and flags cannot be changed later", async () => {
    await expect(createAccount(ctx, { code: "7100", name: "x", type: "income", isPaymentAccount: true })).rejects.toBeInstanceOf(ValidationError);
    const a = await createAccount(ctx, { code: "1020", name: "Second bank", type: "asset", isPaymentAccount: true });
    await updateAccount(ctx, { id: a.id, name: "Bank 2", type: "income", isPaymentAccount: false, systemKey: "x" });
    expect(await byCode("1020")).toMatchObject({ name: "Bank 2", type: "asset", isPaymentAccount: true, systemKey: null });
  });

  it("system accounts can be renamed but not archived", async () => {
    const system = (await listAccounts(ctx, {})).filter((a) => a.systemKey);
    expect(system.map((a) => a.code)).toEqual(["1100", "1200", "2100", "2200", "3100", "3900", "6900"]);
    for (const a of system) await expect(archiveAccount(ctx, { id: a.id })).rejects.toThrow(new ConflictError("system_account"));
    expect((await updateAccount(ctx, { id: system[0]!.id, name: "Debtors" })).name).toBe("Debtors");
  });

  it("needs books, and does not find accounts of another tenant", async () => {
    await expect(createAccount(await newOrg(U), { code: "1", name: "x", type: "asset" })).rejects.toThrow(new NotFoundError("books"));
    const other = await newBooks(U);
    const { id } = await byCode("1000");
    await expect(updateAccount(other, { id, name: "x" })).rejects.toThrow(new NotFoundError("account"));
    await expect(archiveAccount(other, { id })).rejects.toThrow(new NotFoundError("account"));
  });
});

describe("access", () => {
  const id = randomUUID();
  const calls: Record<string, unknown> = {
    setupBooks: GERMAN,
    getBooks: {},
    updateBooks: { invoicePrefix: "R" },
    setFirstNumber: { kind: "invoice", fiscalYear: 2026, firstNumber: 42 },
    listAccounts: {},
    createAccount: { code: "9999", name: "x", type: "asset" },
    updateAccount: { id, name: "x" },
    archiveAccount: { id },
    getToday: {},
    setOpeningBalance: { accountId: id, date: "2026-01-01", amount: 1n, expectedEntryId: null },
    listJournal: {},
    getJournalEntry: { id },
  };

  it("lists every function of the service", () => {
    expect(Object.entries(service).filter(([, v]) => typeof v === "function").map(([k]) => k).sort()).toEqual(Object.keys(calls).sort());
  });

  it.each(Object.keys(calls))("%s refuses Members, Viewers and grants with scope own or team", async (name) => {
    const fn = (service as unknown as Record<string, (c: RequestContext, i: unknown) => Promise<unknown>>)[name]!;
    const refused = [mk(U, ctx.tenantId, "member"), mk(U, ctx.tenantId, "viewer"), withFinanceScope(ctx, "own"), withFinanceScope(ctx, "team")];
    for (const c of refused) await expect(fn(c, calls[name])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("an Accountant may use the books", async () => {
    const accountant = mk(U, ctx.tenantId, "accountant");
    expect((await listAccounts(accountant, {})).length).toBeGreaterThan(12);
    await createAccount(accountant, { code: "9000", name: "By the accountant", type: "expense" });
  });
});
