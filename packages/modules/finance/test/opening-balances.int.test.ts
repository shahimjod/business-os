import { ConflictError, NotFoundError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { archiveAccount, createAccount, getJournalEntry, getToday, listAccounts, listJournal, setOpeningBalance, updateBooks } from "../src/service";
import { postEntry } from "../src/posting";
import { audits, events, newBooks, openTx, startEnv, stopEnv, untilBlocked, type Env } from "./helpers";

const U = "fin-opening";
let env: Env;
let ctx: RequestContext;
beforeAll(async () => {
  env = await startEnv(U);
});
beforeEach(async () => {
  ctx = await newBooks(U);
});
afterAll(() => stopEnv(env));

const account = async (code: string) => (await listAccounts(ctx, {})).find((a) => a.code === code)!;
const set = async (code: string, date: string, amount: bigint) => {
  const a = await account(code);
  await setOpeningBalance(ctx, { accountId: a.id, date, amount, expectedEntryId: a.opening?.entryId ?? null });
};
/** Opening entries and reversals, oldest date first, as [date, amount on the account]. */
const lines = async (code: string) => {
  const a = await account(code);
  const { items } = await listJournal(ctx, {});
  const entries = await Promise.all(items.map((e) => getJournalEntry(ctx, { id: e.id })));
  return entries.flatMap((e) => e.lines.filter((l) => l.accountId === a.id).map((l) => [e.entryDate, l.amount] as const)).sort(([d1, a1], [d2, a2]) => d1.localeCompare(d2) || Number(a2 - a1));
};
const expectSumZero = async () => expect((await listAccounts(ctx, {})).reduce((sum, a) => sum + a.balance, 0n)).toBe(0n);

describe("setOpeningBalance", () => {
  it("posts debit and credit amounts against account 3900", async () => {
    await set("1000", "2026-03-31", 150_000n);
    await set("2100", "2026-03-31", -40_000n);
    expect(await account("1000")).toMatchObject({ balance: 150_000n, opening: { date: "2026-03-31", amount: 150_000n } });
    expect(await account("2100")).toMatchObject({ balance: -40_000n, opening: { amount: -40_000n } });
    expect(await account("3900")).toMatchObject({ balance: -110_000n, opening: null });
    expect((await account("1010")).opening).toBeNull();
    await expectSumZero();
    expect(await audits(ctx, "journal_entry.posted")).toHaveLength(2);
    expect((await events(ctx)).filter((e) => e === "finance.opening_balance.set")).toHaveLength(2);
  });

  it("corrects again and again: each entry is reversed on its own date", async () => {
    await set("1000", "2025-12-31", 100n);
    const first = (await account("1000")).opening!;
    // A posting of today keeps its place: the reversal of 2025 takes its number from the series of 2025.
    await set("1010", "2026-05-01", 7n);
    await set("1000", "2026-01-31", 200n);
    await set("1000", "2026-01-31", -300n);
    await set("1000", "2025-11-30", 400n);
    expect(await lines("1000")).toEqual([
      ["2025-11-30", 400n],
      ["2025-12-31", 100n],
      ["2025-12-31", -100n],
      ["2026-01-31", 300n],
      ["2026-01-31", 200n],
      ["2026-01-31", -200n],
      ["2026-01-31", -300n],
    ]);
    const now = await account("1000");
    expect(now).toMatchObject({ balance: 400n, opening: { date: "2025-11-30", amount: 400n } });
    expect(now.opening!.entryId).not.toBe(first.entryId);
    const numbers = (await listJournal(ctx, {})).items.map((e) => e.entryNo).sort();
    expect(numbers).toEqual(["JE-2025-0001", "JE-2025-0002", "JE-2025-0003", "JE-2026-0001", "JE-2026-0002", "JE-2026-0003", "JE-2026-0004", "JE-2026-0005"]);
    await expectSumZero();
  });

  it("removes with 0 and can be set again", async () => {
    await expect(set("1000", "2026-01-01", 0n)).rejects.toBeInstanceOf(ValidationError);
    for (const amount of [500n, 600n]) {
      await set("1000", "2026-01-01", amount);
      expect((await account("1000")).balance).toBe(amount);
      await set("1000", "2026-02-02", 0n);
      expect(await account("1000")).toMatchObject({ balance: 0n, opening: null });
      await expect(set("1000", "2026-01-01", 0n)).rejects.toBeInstanceOf(ValidationError);
    }
    await expectSumZero();
  });

  it("changes nothing when date and amount are the same", async () => {
    await set("1000", "2026-01-01", 500n);
    const before = await account("1000");
    await set("1000", "2026-01-01", 500n);
    expect(await account("1000")).toEqual(before);
    expect((await listJournal(ctx, {})).items).toHaveLength(1);
    expect((await events(ctx)).filter((e) => e === "finance.opening_balance.set")).toHaveLength(1);
  });

  it("counts other postings of the account, but not as its opening balance", async () => {
    const [bank, sales] = [await account("1000"), await account("4000")];
    await set("1000", "2026-01-01", 500n);
    await withTenant(ctx.tenantId, (tx) =>
      postEntry(tx, ctx, { date: "2026-02-01", source: { type: "test", id: crypto.randomUUID() }, memo: null, lines: [{ accountId: bank.id, amount: 30n }, { accountId: sales.id, amount: -30n }] }),
    );
    await set("1000", "2026-01-01", 900n);
    expect(await account("1000")).toMatchObject({ balance: 930n, opening: { amount: 900n } });
    await expectSumZero();
  });

  it("refuses a form that was opened with another opening entry", async () => {
    const { id: accountId } = await account("1000");
    const changed = new ConflictError("opening_balance_changed");
    const call = (amount: bigint, expectedEntryId: string | null) => setOpeningBalance(ctx, { accountId, date: "2026-01-01", amount, expectedEntryId });
    await expect(call(1n, crypto.randomUUID())).rejects.toThrow(changed);
    await call(1n, null);
    const { entryId } = (await account("1000")).opening!;
    await expect(call(1n, null)).rejects.toThrow(changed);
    await call(2n, entryId);
    await expect(call(3n, entryId)).rejects.toThrow(changed);
    await expect(call(0n, entryId)).rejects.toThrow(changed);
    expect((await account("1000")).balance).toBe(2n);
  });

  it("two calls at the same moment: one wins, and one opening balance remains", async () => {
    for (const amounts of [[100n, 200n], [300n, 400n], [0n, 500n]] as const) {
      const a = await account("1000");
      // Holds the account, so that both calls are really open at the same time.
      const holder = await openTx(ctx, (tx) => tx.execute(`select 1 from ledger_accounts where id = '${a.id}' for update`));
      const calls = Promise.allSettled(amounts.map((amount) => setOpeningBalance(ctx, { accountId: a.id, date: "2026-01-01", amount, expectedEntryId: a.opening?.entryId ?? null })));
      await untilBlocked(env, 2);
      await holder.finish("commit");
      const results = await calls;
      const won = results.findIndex((r) => r.status === "fulfilled");
      expect(results[1 - won]).toMatchObject({ status: "rejected", reason: new ConflictError("opening_balance_changed") });
      const after = await account("1000");
      expect(after.balance).toBe(amounts[won]);
      expect(after.opening?.amount ?? 0n).toBe(amounts[won]);
    }
    await expectSumZero();
  });

  it("two accounts corrected at once in opposite directions across a financial year both succeed", async () => {
    await set("1000", "2025-12-31", 1n);
    await set("1010", "2026-01-31", 1n);
    for (let round = 1; round <= 15; round++) {
      const [d1, d2] = round % 2 ? ["2026-01-31", "2025-12-31"] : ["2025-12-31", "2026-01-31"];
      const [a, b] = [await account("1000"), await account("1010")];
      const change = (x: typeof a, date: string) => setOpeningBalance(ctx, { accountId: x.id, date, amount: BigInt(round + 1), expectedEntryId: x.opening!.entryId });
      await Promise.all([change(a, d1), change(b, d2)]);
    }
    expect((await account("1000")).opening).toMatchObject({ date: "2026-01-31", amount: 16n });
    expect((await account("1010")).opening).toMatchObject({ date: "2025-12-31", amount: 16n });
    await expectSumZero();
  });

  it("an account archived at the same moment gets the opening balance before, or is refused", async () => {
    for (let round = 0; round < 10; round++) {
      const { id } = await createAccount(ctx, { code: `80${round}`, name: "Old bank", type: "asset" });
      const [opening, archiving] = await Promise.allSettled([setOpeningBalance(ctx, { accountId: id, date: "2026-01-01", amount: 5n, expectedEntryId: null }), archiveAccount(ctx, { id })]);
      expect(archiving.status).toBe("fulfilled");
      if (opening.status === "rejected") expect(opening.reason).toEqual(new ConflictError("archived"));
      expect((await account(`80${round}`)).balance).toBe(opening.status === "fulfilled" ? 5n : 0n);
    }
    await expectSumZero();
  });

  it("does not find accounts of another tenant", async () => {
    const { id: accountId } = await account("1000");
    const other = await newBooks(U);
    await expect(setOpeningBalance(other, { accountId, date: "2026-01-01", amount: 1n, expectedEntryId: null })).rejects.toThrow(new NotFoundError("account"));
    await set("1000", "2026-01-01", 5n);
    expect((await listAccounts(other, {})).every((a) => a.balance === 0n && a.opening === null)).toBe(true);
  });

  it("refuses account 3900, receivables and archived accounts", async () => {
    for (const code of ["3900", "1100"]) await expect(set(code, "2026-01-01", 1n)).rejects.toThrow(new ConflictError("opening_balance_refused"));
    const { id } = await createAccount(ctx, { code: "1020", name: "Old bank", type: "asset", isPaymentAccount: true });
    await archiveAccount(ctx, { id });
    await expect(set("1020", "2026-01-01", 1n)).rejects.toThrow(new ConflictError("archived"));
  });

  it("takes today and no later date, in the tenant's time zone", async () => {
    for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      ctx = await newBooks(U);
      await env.owner.query("update tenants set time_zone = $1 where id = $2", [zone, ctx.tenantId]);
      const today = await getToday(ctx, {});
      expect(today).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date()));
      const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
      await expect(set("1000", tomorrow, 1n)).rejects.toMatchObject({ message: "opening_balance_future", fields: ["date"] });
      await set("1000", today, 1n);
      expect((await account("1000")).balance).toBe(1n);
    }
  });

  it("respects the lock date, and a refused correction changes nothing", async () => {
    await set("1000", "2026-01-31", 100n);
    await set("1010", "2026-03-15", 100n);
    await updateBooks(ctx, { lockDate: "2026-02-28" });
    const before = await listAccounts(ctx, {});
    const locked = new ConflictError("books_locked");
    await expect(set("2100", "2026-02-28", -1n)).rejects.toThrow(locked); // new, locked date
    await expect(set("1000", "2026-03-01", 200n)).rejects.toThrow(locked); // the old entry is locked
    await expect(set("1000", "2026-03-01", 0n)).rejects.toThrow(locked);
    await expect(set("1010", "2026-02-01", 200n)).rejects.toThrow(locked); // fails after the reversal was posted
    expect(await listAccounts(ctx, {})).toEqual(before);
    expect((await listJournal(ctx, {})).items).toHaveLength(2);
    await set("1010", "2026-03-01", 200n);
  });

  it("limits the amount", async () => {
    await expect(set("1000", "2026-01-01", 10n ** 15n)).rejects.toBeInstanceOf(ValidationError);
    await expect(set("1000", "2026-01-01", -(10n ** 15n))).rejects.toBeInstanceOf(ValidationError);
  });
});
