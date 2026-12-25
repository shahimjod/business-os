import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { consumeUsage, lockUsage, UsageBusyError, UsageLimitError, withTenant, type RequestContext } from "../src";
import { setAppDb } from "../src/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190a000-0000-7000-8000-0000000000da";
const B = "0190a000-0000-7000-8000-0000000000db";
const USERS = ["usage-1", "usage-2"];

let owner: pg.Pool;
let db: Db;
let n = 0;

const ctx = (userId: string, tenantId = A): RequestContext => ({ userId, tenantId, grants: [], teamUserIds: [], via: "ui" });
/** A fresh action per test, so tests share no counter. */
const action = () => `test.${++n}`;
const use = (c: RequestContext, name: string, amount: number, limit = 10) => withTenant(c.tenantId, (tx) => consumeUsage(tx, c, name, amount, limit));
const stored = (c: RequestContext, name: string) =>
  withTenant(c.tenantId, async (tx) => {
    const r = await tx.execute(`select used from usage_counters where user_id = '${c.userId}' and action = '${name}'`);
    return (r.rows[0] as { used: number } | undefined)?.used ?? 0;
  });
/** Moves the window of a counter into the past. */
const age = (c: RequestContext, name: string, interval: string) =>
  withTenant(c.tenantId, (tx) =>
    tx.execute(`update usage_counters set window_start = window_start - interval '${interval}' where user_id = '${c.userId}' and action = '${name}'`),
  );

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'usage-a'), ('${B}', 'B', 'usage-b') on conflict do nothing`);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("consumeUsage", () => {
  it("allows up to the limit and refuses above it, without counting the refused amount", async () => {
    const c = ctx("usage-1");
    const name = action();
    await use(c, name, 4);
    await use(c, name, 6);
    await expect(use(c, name, 1)).rejects.toBeInstanceOf(UsageLimitError);
    expect(await stored(c, name)).toBe(10);
  });

  it("refuses a first amount that is over the limit, and stores nothing", async () => {
    const c = ctx("usage-1");
    const name = action();
    await expect(use(c, name, 11)).rejects.toBeInstanceOf(UsageLimitError);
    expect(await stored(c, name)).toBe(0);
  });

  it("says how long until the window ends, then allows again", async () => {
    const c = ctx("usage-1");
    const name = action();
    await use(c, name, 10);
    await age(c, name, "50 minutes");
    const error = await use(c, name, 1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UsageLimitError);
    const { retryAfterSeconds } = error as UsageLimitError;
    expect(retryAfterSeconds).toBeGreaterThan(590);
    expect(retryAfterSeconds).toBeLessThanOrEqual(600);
    await age(c, name, "10 minutes");
    await use(c, name, 3);
    expect(await stored(c, name)).toBe(3);
  });

  it("counts two users and two tenants independently", async () => {
    const name = action();
    await use(ctx("usage-1"), name, 10);
    await use(ctx("usage-2"), name, 10);
    await use(ctx("usage-1", B), name, 10);
    await expect(use(ctx("usage-1"), name, 1)).rejects.toBeInstanceOf(UsageLimitError);
    await expect(use(ctx("usage-2"), name, 1)).rejects.toBeInstanceOf(UsageLimitError);
  });

  it("cannot be passed by parallel calls, on a new counter either", async () => {
    const c = ctx("usage-1");
    const name = action();
    const results = await Promise.allSettled(Array.from({ length: 25 }, () => use(c, name, 1)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(UsageLimitError);
    expect(await stored(c, name)).toBe(10);
  });

  it("uses nothing when the transaction fails afterwards", async () => {
    const c = ctx("usage-1");
    const name = action();
    await use(c, name, 2);
    await expect(
      withTenant(A, async (tx) => {
        await consumeUsage(tx, c, name, 5, 10);
        throw new Error("chunk failed");
      }),
    ).rejects.toThrow("chunk failed");
    expect(await stored(c, name)).toBe(2);
  });

  it("refuses an amount that would lower the counter", async () => {
    const c = ctx("usage-1");
    for (const amount of [0, -5, 1.5, Number.NaN]) await expect(use(c, action(), amount)).rejects.toThrow(RangeError);
  });
});

describe("lockUsage", () => {
  it("answers busy at once while the same user holds it, and only that user, tenant and action", async () => {
    const name = action();
    const lock = (c: RequestContext, what = name) => withTenant(c.tenantId, (tx) => lockUsage(tx, c, what));
    await withTenant(A, async (tx) => {
      await lockUsage(tx, ctx("usage-1"), name);
      await expect(lock(ctx("usage-1"))).rejects.toBeInstanceOf(UsageBusyError);
      await lock(ctx("usage-2"));
      await lock(ctx("usage-1", B));
      await lock(ctx("usage-1"), action());
    });
    // Released with the transaction.
    await lock(ctx("usage-1"));
  });
});
