import { fileURLToPath } from "node:url";
import { inArray, sql } from "drizzle-orm";
import { outboxEvents, tenants, workerDb } from "@orbit/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHandlers, registerHandler } from "../src/handlers";
import { dispatchBatch } from "../src/outbox-dispatcher";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const T = "0190a000-0000-7000-8000-0000000000d7";
const db = workerDb(process.env.DATABASE_URL_TEST_WORKER);

const seed = async (n: number, attempts = 0) => {
  const rows = await db.insert(outboxEvents).values(Array.from({ length: n }, () => ({ tenantId: T, type: "t.x", payload: { a: 1 }, attempts }))).returning();
  return rows.map((r) => r.id);
};
const get = async (ids: string[]) => db.select().from(outboxEvents).where(inArray(outboxEvents.id, ids));

beforeAll(async () => {
  await db.insert(tenants).values({ id: T, name: "Disp", slug: "disp-t7" }).onConflictDoNothing();
});
beforeEach(async () => {
  clearHandlers();
  await db.delete(outboxEvents); // dispatcher is cross-tenant: clear leftovers from other test files
});
afterAll(async () => {
  await db.delete(outboxEvents); // dispatcher is cross-tenant: clear leftovers from other test files
  await db.$client.end();
});

describe("dispatchBatch", () => {
  it("processes events and marks processed_at", async () => {
    const ids = await seed(2);
    const seen: string[] = [];
    registerHandler("t.x", async (e) => void seen.push(e.id));
    expect(await dispatchBatch({ db })).toEqual({ processed: 2, failed: 0, dropped: 0 });
    expect(seen.sort()).toEqual([...ids].sort());
    expect((await get(ids)).every((r) => r.processedAt)).toBe(true);
  });

  it("failing handler increments attempts, stores error, stays unprocessed", async () => {
    const ids = await seed(1);
    registerHandler("t.x", async () => { throw new Error("boom"); });
    expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 1, dropped: 0 });
    const [r] = await get(ids);
    expect(r).toMatchObject({ attempts: 1, lastError: "boom", processedAt: null });
  });

  it("concurrent calls run each event exactly once", async () => {
    const ids = await seed(6);
    let calls = 0;
    registerHandler("t.x", async () => { calls++; await new Promise((r) => setTimeout(r, 40)); });
    const [a, b] = await Promise.all([dispatchBatch({ db }), dispatchBatch({ db })]);
    expect(calls).toBe(ids.length);
    expect(a.processed + b.processed).toBe(ids.length);
  });

  it("skips events with attempts >= 10", async () => {
    const ids = await seed(1, 10);
    let calls = 0;
    registerHandler("t.x", async () => void calls++);
    expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 0, dropped: 0 });
    expect(calls).toBe(0);
    expect((await get(ids))[0]!.processedAt).toBeNull();
  });

  it("event with no handler is marked processed", async () => {
    const ids = await seed(1);
    expect(await dispatchBatch({ db })).toEqual({ processed: 1, failed: 0, dropped: 0 });
    expect((await get(ids))[0]!.processedAt).not.toBeNull();
  });

  it("backs off after failure until available_at passes", async () => {
    const ids = await seed(1);
    registerHandler("t.x", async () => { throw new Error("boom"); });
    expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 1, dropped: 0 });
    expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 0, dropped: 0 });
    await db.update(outboxEvents).set({ availableAt: sql`now() - interval '1 second'` }).where(inArray(outboxEvents.id, ids));
    expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 1, dropped: 0 });
    expect((await get(ids))[0]!.attempts).toBe(2);
  });

  it("hung handler times out and counts as failure", async () => {
    const ids = await seed(1);
    registerHandler("t.x", () => new Promise<void>(() => {}));
    expect(await dispatchBatch({ db, handlerTimeoutMs: 100 })).toEqual({ processed: 0, failed: 1, dropped: 0 });
    expect((await get(ids))[0]).toMatchObject({ attempts: 1, lastError: "handler timeout", processedAt: null });
  });

  it("logs once and counts dropped when an event fails its final attempt", async () => {
    const ids = await seed(1, 9);
    registerHandler("t.x", async () => { throw new Error("final"); });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 1, dropped: 1 });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith("outbox event dropped after max attempts", { id: ids[0], type: "t.x", tenantId: T, lastError: "final" });
      expect((await get(ids))[0]).toMatchObject({ attempts: 10, processedAt: null });
      await db.update(outboxEvents).set({ availableAt: sql`now() - interval '1 second'` }).where(inArray(outboxEvents.id, ids));
      expect(await dispatchBatch({ db })).toEqual({ processed: 0, failed: 0, dropped: 0 });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
