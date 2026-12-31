import { eq } from "drizzle-orm";
import { numberSeries } from "@orbit/db";
import { ConflictError, NotFoundError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextNumber } from "../src/numbers";
import { setFirstNumber, updateBooks } from "../src/service";
import { audits, events, newBooks, newOrg, openTx, startEnv, stopEnv, untilBlocked, type Env } from "./helpers";

const U = "fin-numbers";
let env: Env;
beforeAll(async () => {
  env = await startEnv(U);
});
afterAll(() => stopEnv(env));

const next = (ctx: RequestContext, kind: Parameters<typeof nextNumber>[2] = "invoice", date = "2026-12-27") =>
  withTenant(ctx.tenantId, (tx) => nextNumber(tx, ctx, kind, date));

describe("nextNumber", () => {
  it("20 parallel transactions, 5 rolled back, give 1 to 15 without a gap", async () => {
    const ctx = await newBooks(U);
    const r = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        withTenant(ctx.tenantId, async (tx) => {
          const n = await nextNumber(tx, ctx, "invoice", "2026-12-27");
          if (i % 4 === 0) throw new Error("rollback");
          return n;
        }),
      ),
    );
    const got = r.filter((x) => x.status === "fulfilled").map((x) => x.value);
    expect(got.sort()).toEqual(Array.from({ length: 15 }, (_, i) => `INV-2026-${String(i + 1).padStart(4, "0")}`));
    const failed = r.filter((x) => x.status === "rejected").map((x) => (x.reason as Error).message);
    expect(failed).toEqual(Array(5).fill("rollback"));
  });

  it.each([
    ["commit", "INV-2026-0002"],
    ["rollback", "INV-2026-0001"],
  ] as const)("two first users of a year: the second waits, then after a %s gets %s", async (how, expected) => {
    const ctx = await newBooks(U);
    const first = await openTx(ctx, (tx) => nextNumber(tx, ctx, "invoice", "2026-12-27"));
    expect(first.result).toBe("INV-2026-0001");
    const second = next(ctx);
    await untilBlocked(env);
    await first.finish(how);
    expect(await second).toBe(expected);
  });

  it("each kind has its own series and prefix", async () => {
    const ctx = await newBooks(U);
    expect(await next(ctx)).toBe("INV-2026-0001");
    expect(await next(ctx, "credit_note")).toBe("CN-2026-0001");
    expect(await next(ctx, "debit_note")).toBe("DN-2026-0001");
    expect(await next(ctx, "quote")).toBe("QT-2026-0001");
    expect(await next(ctx, "journal")).toBe("JE-2026-0001");
    await updateBooks(ctx, { invoicePrefix: "R" });
    expect(await next(ctx)).toBe("R-2026-0002");
  });

  it("reads the settings FOR SHARE: a change of the prefix waits for a running issue", async () => {
    const ctx = await newBooks(U);
    const issue = await openTx(ctx, (tx) => nextNumber(tx, ctx, "debit_note", "2026-12-27"));
    const change = updateBooks(ctx, { debitNotePrefix: "DBN" });
    await untilBlocked(env);
    await issue.finish("commit");
    expect((await change).debitNotePrefix).toBe("DBN");
    expect(await next(ctx, "debit_note")).toBe("DBN-2026-0002");
  });

  it("an April start puts March and April into two series", async () => {
    const ctx = await newBooks(U, { fiscalYearStartMonth: 4 });
    expect(await next(ctx, "invoice", "2027-03-31")).toBe("INV-2026-0001");
    expect(await next(ctx, "invoice", "2027-04-01")).toBe("INV-2027-0001");
    expect(await next(ctx, "invoice", "2027-02-10")).toBe("INV-2026-0002");
  });

  it("stops after 999999, so that a number has at most 16 characters", async () => {
    const ctx = await newBooks(U);
    await updateBooks(ctx, { invoicePrefix: "LONG" });
    await setFirstNumber(ctx, { kind: "invoice", fiscalYear: 2026, firstNumber: 899_999 });
    expect(await next(ctx)).toBe("LONG-2026-899999");
    const counter = () => withTenant(ctx.tenantId, (tx) => tx.select().from(numberSeries).where(eq(numberSeries.kind, "invoice")));
    await withTenant(ctx.tenantId, (tx) => tx.update(numberSeries).set({ nextNumber: 999_999 }));
    expect(await next(ctx)).toBe("LONG-2026-999999");
    const full = await counter();
    await expect(next(ctx)).rejects.toThrow(new ConflictError("series_full"));
    await expect(next(ctx)).rejects.toThrow(new ConflictError("series_full"));
    expect(await counter()).toEqual(full);
    expect(await next(ctx, "invoice", "2027-01-01")).toBe("LONG-2027-0001");
  });

  it("does not limit the journal", async () => {
    const ctx = await newBooks(U);
    await next(ctx, "journal");
    await withTenant(ctx.tenantId, (tx) => tx.update(numberSeries).set({ nextNumber: 1_000_000 }));
    expect(await next(ctx, "journal")).toBe("JE-2026-1000000");
  });

  it("refuses a date that does not exist, and an organization without books", async () => {
    const ctx = await newBooks(U);
    await expect(next(ctx, "invoice", "2026-02-30")).rejects.toBeInstanceOf(ValidationError);
    await expect(next(await newOrg(U))).rejects.toThrow(new NotFoundError("books"));
  });
});

describe("setFirstNumber", () => {
  const first = { kind: "invoice", fiscalYear: 2026, firstNumber: 42 };

  it("sets the next number, may be corrected before the first use, and is refused after it", async () => {
    const ctx = await newBooks(U);
    await setFirstNumber(ctx, { ...first, firstNumber: 420 });
    await setFirstNumber(ctx, first);
    expect(await next(ctx)).toBe("INV-2026-0042");
    await expect(setFirstNumber(ctx, first)).rejects.toThrow(new ConflictError("series_used"));
    expect(await next(ctx)).toBe("INV-2026-0043");
    expect(await audits(ctx, "number_series.first_number_set")).toHaveLength(2);
    expect(await events(ctx)).toContain("finance.number_series.first_number_set");
  });

  it("is refused when the series started without it; other series stay open", async () => {
    const ctx = await newBooks(U);
    await next(ctx);
    await expect(setFirstNumber(ctx, first)).rejects.toThrow(new ConflictError("series_used"));
    await setFirstNumber(ctx, { ...first, fiscalYear: 2027 });
    await setFirstNumber(ctx, { ...first, kind: "debit_note" });
    expect(await next(ctx, "debit_note")).toBe("DN-2026-0042");
    expect(await next(ctx, "invoice", "2027-01-01")).toBe("INV-2027-0042");
  });

  it("waits for a number that is being given at the same moment", async () => {
    const ctx = await newBooks(U);
    const open = await openTx(ctx, (tx) => nextNumber(tx, ctx, "invoice", "2026-12-27"));
    const set = setFirstNumber(ctx, first).catch((e: unknown) => e);
    await untilBlocked(env);
    await open.finish("commit");
    expect(await set).toEqual(new ConflictError("series_used"));
  });

  it("validates its input and needs books", async () => {
    const ctx = await newBooks(U);
    for (const bad of [{ firstNumber: 0 }, { firstNumber: 900_000 }, { fiscalYear: 1 }, { kind: "journal" }]) {
      await expect(setFirstNumber(ctx, { ...first, ...bad })).rejects.toBeInstanceOf(ValidationError);
    }
    await expect(setFirstNumber(await newOrg(U), first)).rejects.toThrow(new NotFoundError("books"));
  });
});
