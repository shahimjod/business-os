import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { financeSettings, journalEntries, journalLines } from "@orbit/db";
import { ConflictError, NotFoundError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { postEntry, reverseEntry, type NewEntry } from "../src/posting";
import { getJournalEntry, listAccounts, listJournal, updateBooks } from "../src/service";
import { audits, newBooks, newOrg, openTx, startEnv, stopEnv, untilBlocked, type Env } from "./helpers";

const U = "fin-journal";
let env: Env;
beforeAll(async () => {
  env = await startEnv(U);
});
afterAll(() => stopEnv(env));

/** New books, with helpers that take account codes. Each test has its own. */
async function open() {
  const ctx = await newBooks(U);
  const acc = Object.fromEntries((await listAccounts(ctx, {})).map((a) => [a.code, a.id]));
  const entry = (lines: [string, bigint][], o: Partial<NewEntry> = {}): NewEntry => ({
    date: "2026-12-27",
    source: { type: "test", id: randomUUID() },
    memo: null,
    lines: lines.map(([code, amount]) => ({ accountId: acc[code] ?? code, amount })),
    ...o,
  });
  const sale = (o: Partial<NewEntry> = {}) => entry([["1100", 11500n], ["4000", -10000n], ["2100", -1500n]], o);
  return { ctx, acc, entry, sale, post: (e: NewEntry) => postIn(ctx, e), reverse: (id: string) => reverseIn(ctx, id) };
}
const postIn = (ctx: RequestContext, e: NewEntry) => withTenant(ctx.tenantId, (tx) => postEntry(tx, ctx, e));
const reverseIn = (ctx: RequestContext, entryId: string) =>
  withTenant(ctx.tenantId, (tx) => reverseEntry(tx, ctx, { entryId, date: "2026-12-28", memo: "Mistake" }));

describe("postEntry", () => {
  it("adds up lines per account, leaves out 0, and uses the base currency for entry and lines", async () => {
    const { ctx, acc, entry, post } = await open();
    const { id, entryNo } = await post(
      entry([["1100", 6000n], ["4000", -10000n], ["1100", 4000n], ["2100", 500n], ["2100", -500n], ["6900", 0n]], { memo: "Two parts" }),
    );
    expect(entryNo).toMatch(/^JE-2026-\d{4}$/);
    const [e] = await withTenant(ctx.tenantId, (tx) => tx.select().from(journalEntries).where(eq(journalEntries.id, id)));
    expect(e).toMatchObject({ entryNo, entryDate: "2026-12-27", currency: "EUR", lineCount: 2, total: 10000n, memo: "Two parts", createdBy: U });
    const lines = await withTenant(ctx.tenantId, (tx) => tx.select().from(journalLines).where(eq(journalLines.entryId, id)).orderBy(journalLines.position));
    expect(lines).toMatchObject([
      { accountId: acc["1100"], position: 1, amount: 10000n, currency: "EUR", currencyAmount: 10000n },
      { accountId: acc["4000"], position: 2, amount: -10000n, currency: "EUR", currencyAmount: -10000n },
    ]);
    expect((await audits(ctx, "journal_entry.posted")).filter((a) => a.entityId === id)).toHaveLength(1);
  });

  it("refuses what the database would refuse, as typed errors", async () => {
    const { entry, sale, post } = await open();
    const bad: NewEntry[] = [
      entry([["1100", 100n], ["4000", -99n]]),
      entry([]),
      entry([["1100", 100n], ["1100", -100n]]),
      entry([["1100", 2n ** 63n], ["4000", -(2n ** 63n)]]),
      sale({ date: "2026-02-30" }),
      sale({ memo: "x".repeat(501) }),
      sale({ memo: "a\u0000b" }),
      sale({ source: { type: "a\u0000b", id: randomUUID() } }),
      sale({ source: { type: "test", id: `${randomUUID()}\u0000` } }),
      sale({ source: { type: "test", id: "no uuid" } }),
    ];
    for (const e of bad) await expect(post(e)).rejects.toBeInstanceOf(ValidationError);
    const e = sale();
    await post(e);
    await expect(post(e)).rejects.toThrow(new ConflictError("already_posted"));
    const twice = sale();
    const r = await Promise.allSettled([post(twice), post(twice)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.find((x) => x.status === "rejected")!.reason).toEqual(new ConflictError("already_posted"));
  });

  it("refuses an account of another tenant and an organization without books", async () => {
    const { entry, sale, post } = await open();
    const theirs = await open();
    await expect(post(entry([["1100", 5n], [theirs.acc["4000"]!, -5n]]))).rejects.toThrow(new NotFoundError("account"));
    await expect(postIn(await newOrg(U), sale())).rejects.toThrow(new NotFoundError("books"));
  });
});

describe("lock date", () => {
  it("refuses a date on or before it", async () => {
    const { ctx, sale, post } = await open();
    await updateBooks(ctx, { lockDate: "2026-11-30" });
    await expect(post(sale({ date: "2026-11-29" }))).rejects.toThrow(new ConflictError("books_locked"));
    await expect(post(sale({ date: "2026-11-30" }))).rejects.toThrow(new ConflictError("books_locked"));
    await post(sale({ date: "2026-12-01" }));
  });

  it("a change waits for a posting that is running", async () => {
    const { ctx, sale, post } = await open();
    const posting = await openTx(ctx, (tx) => postEntry(tx, ctx, sale()));
    let changed = false;
    const change = updateBooks(ctx, { lockDate: "2026-12-31" }).then(() => (changed = true));
    await untilBlocked(env);
    expect(changed).toBe(false);
    await posting.finish("commit");
    await change;
    expect((await listJournal(ctx, {})).items).toHaveLength(1);
    await expect(post(sale())).rejects.toThrow(new ConflictError("books_locked"));
  });

  it("a posting waits for a change that is running, and sees it", async () => {
    const { ctx, sale, post } = await open();
    const change = await openTx(ctx, (tx) => tx.update(financeSettings).set({ lockDate: "2026-12-31" }));
    const posting = post(sale()).catch((e: unknown) => e);
    await untilBlocked(env);
    await change.finish("commit");
    expect(await posting).toEqual(new ConflictError("books_locked"));
    expect((await listJournal(ctx, {})).items).toEqual([]);
  });
});

describe("reverseEntry", () => {
  it("posts the same lines with swapped signs, once", async () => {
    const { ctx, sale, post, reverse } = await open();
    const { id } = await post(sale());
    const r = await reverse(id);
    const e = await getJournalEntry(ctx, { id: r.id });
    expect(e).toMatchObject({ entryNo: r.entryNo, entryDate: "2026-12-28", memo: "Mistake", reversesEntryId: id, total: 11500n });
    expect(e.lines.map((l) => [l.code, l.amount])).toEqual([["1100", -11500n], ["4000", 10000n], ["2100", 1500n]]);
    await expect(reverse(id)).rejects.toThrow(new ConflictError("already_reversed"));
  });

  it("refuses an entry id that is not a uuid", async () => {
    const { reverse } = await open();
    for (const id of ["no uuid", `${randomUUID()}\u0000`]) await expect(reverse(id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("two at once: one succeeds", async () => {
    const { sale, post, reverse } = await open();
    const { id } = await post(sale());
    const r = await Promise.allSettled([reverse(id), reverse(id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.find((x) => x.status === "rejected")!.reason).toEqual(new ConflictError("already_reversed"));
  });

  it("does not find an entry of another tenant", async () => {
    const { sale, post } = await open();
    const { id } = await post(sale());
    await expect(reverseIn(await newBooks(U), id)).rejects.toThrow(new NotFoundError("journal entry"));
  });
});

describe("reading", () => {
  it("listAccounts returns balances that add up to 0", async () => {
    const { ctx, entry, sale, post } = await open();
    await post(sale());
    await post(entry([["1000", 5000n], ["1100", -5000n]]));
    const accounts = await listAccounts(ctx, {});
    expect(Object.fromEntries(accounts.filter((a) => a.balance !== 0n).map((a) => [a.code, a.balance]))).toEqual({
      "1000": 5000n, "1100": 6500n, "2100": -1500n, "4000": -10000n,
    });
    expect(accounts.reduce((s, a) => s + a.balance, 0n)).toBe(0n);
  });

  it("listJournal pages from the newest date, without gaps or repeats", async () => {
    const { ctx, sale, post } = await open();
    for (const date of ["2026-12-02", "2026-12-03", "2026-12-01", "2026-12-02"]) await post(sale({ date }));
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listJournal(ctx, { limit: 1, cursor });
      expect(page.items).toHaveLength(1);
      seen.push(...page.items.map((e) => `${e.entryDate} ${e.entryNo}`));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual(["2026-12-03 JE-2026-0002", "2026-12-02 JE-2026-0004", "2026-12-02 JE-2026-0001", "2026-12-01 JE-2026-0003"]);
    const forged = Buffer.from(JSON.stringify(["name", "desc", "no date", randomUUID()])).toString("base64url");
    for (const bad of ["x", forged]) await expect(listJournal(ctx, { cursor: bad })).rejects.toBeInstanceOf(ValidationError);
  });

  it("getJournalEntry hides entries of other tenants", async () => {
    const { ctx, sale, post } = await open();
    const { id } = await post(sale());
    expect((await getJournalEntry(ctx, { id })).lines).toHaveLength(3);
    await expect(getJournalEntry(await newBooks(U), { id })).rejects.toThrow(new NotFoundError("journal entry"));
  });
});
