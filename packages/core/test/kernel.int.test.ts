import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq } from "drizzle-orm";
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

  it("rejects bad input with issue paths", async () => {
    const err = await create(ctx, { name: "" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues.map((i) => i.path)).toContainEqual(["name"]);
  });
});
