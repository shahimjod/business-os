import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { asc, eq, sql } from "drizzle-orm";
import { appDb, auditLog, outboxEvents, teams } from "@orbit/db";
import { z } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineMutation, ForbiddenError, ValidationError, withTenant, type RequestContext } from "../src";
import { setAppDb } from "../src/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const K = "0190a000-0000-7000-8000-0000000000e1";
const ctx: RequestContext = {
  userId: "kernel-user",
  tenantId: K,
  grants: [{ permission: "org.team.create", scope: "all" }],
  teamUserIds: [],
  via: "api",
};

const input = z.object({ name: z.string().min(1) });

const create = defineMutation({
  name: "test.team.create",
  permission: "org.team.create",
  input,
  run: async ({ tx, input, emit, audit }) => {
    const [t] = await tx.insert(teams).values({ tenantId: K, name: input.name }).returning();
    audit({ action: "team.created", entityType: "team", entityId: t!.id, after: { name: t!.name, amount: 12345678901234567890n } });
    emit("org.team.created", { id: t!.id });
    return t!;
  },
});

const failing = defineMutation({
  name: "test.team.fail",
  permission: "org.team.create",
  input,
  run: async ({ tx, input, emit, audit }) => {
    const [t] = await tx.insert(teams).values({ tenantId: K, name: input.name }).returning();
    audit({ action: "team.created", entityType: "team", entityId: t!.id });
    emit("org.team.created", {});
    throw new Error("boom");
  },
});

let owner: pg.Pool;
const counts = () =>
  withTenant(K, async (tx) => ({
    teams: (await tx.select().from(teams)).length,
    audit: (await tx.select().from(auditLog)).length,
    outbox: (await tx.select().from(outboxEvents)).length,
  }));

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  await owner.query(`insert into tenants (id, name, slug) values ('${K}', 'K', 'kernel-k') on conflict do nothing`);
  setAppDb(appDb(process.env.DATABASE_URL_TEST_APP!));
});
afterAll(async () => {
  await owner.end();
});

describe("mutation kernel", () => {
  it("writes row, audit and outbox atomically (bigint serialized as string)", async () => {
    const t = await create(ctx, { name: "Ops" });
    const r = await withTenant(K, async (tx) => ({
      a: await tx.select().from(auditLog).where(eq(auditLog.entityId, t.id)),
      o: await tx.select().from(outboxEvents).where(eq(outboxEvents.type, "org.team.created")),
    }));
    expect(r.a).toHaveLength(1);
    expect(r.a[0]).toMatchObject({ via: "api", actorUserId: "kernel-user", action: "team.created" });
    expect(r.a[0]!.after).toMatchObject({ name: "Ops", amount: "12345678901234567890" });
    expect(r.o).toHaveLength(1);
  });

  it("rolls back everything when run throws, original error propagates", async () => {
    const before = await counts();
    await expect(failing(ctx, { name: "X" })).rejects.toThrow("boom");
    expect(await counts()).toEqual(before);
  });

  it("forbids without grant, writes nothing", async () => {
    const before = await counts();
    await expect(create({ ...ctx, grants: [] }, { name: "X" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await counts()).toEqual(before);
  });

  it("auditMany writes one row per entry (across the 1,000-row chunk) with the same fields as audit()", async () => {
    const ids = Array.from({ length: 1001 }, () => randomUUID());
    const entry = (entityType: string, id: string, i: number) => ({ action: "kernel.bulk", entityType, entityId: id, before: { i }, after: { amount: 5n } });
    const bulk = defineMutation({
      name: "test.audit.bulk",
      permission: "org.team.create",
      input: z.object({}),
      run: async ({ audit, auditMany }) => {
        ids.slice(0, 3).forEach((id, i) => audit(entry("single", id, i)));
        auditMany(ids.map((id, i) => entry("many", id, i)));
      },
    });
    await bulk({ ...ctx, ip: "10.0.0.1", userAgent: "ua-test" }, {});
    const rows = (entityType: string) =>
      withTenant(K, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityType, entityType)).orderBy(asc(auditLog.entityId)));
    const strip = ({ id: _id, createdAt: _c, entityType: _t, ...rest }: Record<string, unknown>) => rest;
    const many = await rows("many");
    const single = await rows("single");
    expect(many).toHaveLength(1001);
    expect(single).toHaveLength(3);
    expect(single.map(strip)).toEqual(many.filter((r) => single.some((x) => x.entityId === r.entityId)).map(strip));
    expect(single[0]).toMatchObject({ tenantId: K, actorUserId: "kernel-user", via: "api", ip: "10.0.0.1", userAgent: "ua-test", after: { amount: "5" } });
  });

  it("writes emitted events in chunked multi-row inserts, in emit order, rolled back on failure", async () => {
    const emitMany = defineMutation({
      name: "test.event.bulk",
      permission: "org.team.create",
      input: z.object({ poison: z.boolean() }),
      run: async ({ input, emit, audit }) => {
        // jsonb rejects a NUL byte: event 1001 fails in the second insert, after the first chunk is written.
        for (let i = 0; i < 1001; i++) emit("kernel.event.bulk", { i, amount: 5n, ...(input.poison && i === 1000 && { bad: "\u0000" }) });
        audit({ action: "kernel.events", entityType: "kernel", entityId: randomUUID() });
      },
    });
    const before = await counts();
    await expect(emitMany(ctx, { poison: true })).rejects.toThrow(/insert into "outbox_events"/);
    expect(await counts()).toEqual(before);

    await emitMany(ctx, { poison: false });
    // cmin = the statement within the transaction that wrote the row.
    const { rows } = await withTenant(K, (tx) =>
      tx.execute<{ stmt: string; payload: { i: number; amount: string }; tenant_id: string }>(
        sql`select cmin::text as stmt, payload, tenant_id from outbox_events where type = 'kernel.event.bulk' order by id`,
      ),
    );
    expect(rows.map((r) => r.payload.i)).toEqual(Array.from({ length: 1001 }, (_, i) => i));
    expect(rows[0]).toMatchObject({ tenant_id: K, payload: { amount: "5" } });
    expect(new Set(rows.map((r) => r.stmt)).size).toBe(2);
  });

  it("rejects bad input with issue paths", async () => {
    const err = await create(ctx, { name: "" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues.map((i) => i.path)).toContainEqual(["name"]);
  });
});
