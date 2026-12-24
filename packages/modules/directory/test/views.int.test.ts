import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq, sql } from "drizzle-orm";
import { appDb, auditLog, savedViews, type Db } from "@orbit/db";
import { ConflictError, defaultRoleGrants, ForbiddenError, NotFoundError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createView, deleteView, guarded, listViews, renameView, setViewShared } from "../src/views";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let other: RequestContext;

const USERS = ["vw-owner", "vw-m1", "vw-m2", "vw-other", "vw-conc"];
const CO = "directory.company";
const mk = (userId: string, tenantId: string, role: "owner" | "member"): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants(role), teamUserIds: [], via: "ui" });

async function addMember(tenantId: string, userId: string) {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    await c.query("insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, $2)", [tenantId, userId]);
    await c.query("commit");
  } finally {
    c.release();
  }
}

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "vw-owner", name: "Views A" });
  const b = await createOrganization({ userId: "vw-other", name: "Views B" });
  for (const u of ["vw-m1", "vw-m2"]) await addMember(a.tenantId, u);
  admin = mk("vw-owner", a.tenantId, "owner");
  m1 = mk("vw-m1", a.tenantId, "member");
  m2 = mk("vw-m2", a.tenantId, "member");
  other = mk("vw-other", b.tenantId, "owner");
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("saved views", () => {
  it("rejects a NUL character in the name", async () => {
    await expect(createView(admin, { module: CO, name: "a\u0000b", query: {} })).rejects.toBeInstanceOf(ValidationError);
  });

  it("member cannot create a shared view", async () => {
    await expect(createView(m1, { module: CO, name: "S", query: {}, shared: true })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("member sees admin's shared view, cannot delete, rename or unshare it", async () => {
    const v = await createView(admin, { module: CO, name: "Team view", query: { sort: "created" }, shared: true });
    expect((await listViews(m1, { module: CO })).find((x) => x.id === v.id)).toMatchObject({ shared: true, mine: false });
    await expect(deleteView(m1, { id: v.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(renameView(m1, { id: v.id, name: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(setViewShared(m1, { id: v.id, shared: false })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a private view is invisible and untouchable to another user, even an admin", async () => {
    const v = await createView(m1, { module: CO, name: "Private", query: {} });
    expect((await listViews(m2, { module: CO })).some((x) => x.id === v.id)).toBe(false);
    expect((await listViews(admin, { module: CO })).some((x) => x.id === v.id)).toBe(false);
    for (const c of [m2, admin]) {
      await expect(renameView(c, { id: v.id, name: "z" })).rejects.toBeInstanceOf(NotFoundError);
      await expect(deleteView(c, { id: v.id })).rejects.toBeInstanceOf(NotFoundError);
      await expect(setViewShared(c, { id: v.id, shared: false })).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  it("other tenant cannot see or touch a view", async () => {
    const v = await createView(admin, { module: CO, name: "Tenant A only", query: {}, shared: true });
    expect((await listViews(other, { module: CO })).some((x) => x.id === v.id)).toBe(false);
    await expect(deleteView(other, { id: v.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("owner_id comes from ctx.userId, never from input", async () => {
    const v = await createView(m1, { module: CO, name: "Spoof", query: {}, ownerId: "vw-owner" } as never).catch((e) => e);
    // extra top-level key is stripped; the owner is the caller
    const row = v instanceof Error ? null : (await withTenant(m1.tenantId, (tx) => tx.select().from(savedViews).where(eq(savedViews.id, v.id))))[0];
    expect(row?.ownerId).toBe("vw-m1");
  });

  it("unknown owner FK and duplicate names map to generic errors", async () => {
    await createView(m1, { module: CO, name: "Dup", query: {} });
    const e = await createView(m1, { module: CO, name: "dUP", query: {} }).catch((x) => x);
    expect(e).toBeInstanceOf(ConflictError);
    expect(e.message).toBe("view_name_taken");
    const ghost = { ...m1, userId: "no-such-user" };
    const g = await createView(ghost, { module: CO, name: "Ghost", query: {} }).catch((x) => x);
    expect(g).toBeInstanceOf(ConflictError);
    expect(g.message).not.toMatch(/saved_views|constraint|fk/i);
  });

  it("query is parsed on read; unknown keys dropped", async () => {
    const id = "0190d000-0000-7000-8000-0000000000e7";
    await withTenant(m2.tenantId, (tx) =>
      tx.insert(savedViews).values({ id, tenantId: m2.tenantId, ownerId: "vw-m2", module: CO, name: "Stale", query: { sort: "name", evil: 1 } }),
    );
    const v = (await listViews(m2, { module: CO })).find((x) => x.id === id)!;
    expect(v.query).not.toHaveProperty("evil");
    expect(v.query.sort).toBe("name");
  });

  it("invalid query on create is a ValidationError", async () => {
    await expect(createView(m1, { module: CO, name: "Bad", query: { sort: "domain" } })).rejects.toBeInstanceOf(ValidationError);
    await expect(createView(m1, { module: CO, name: "Bad2", query: { evil: 1 } })).rejects.toBeInstanceOf(ValidationError);
  });

  it("51st view is a ConflictError", async () => {
    for (let i = 0; i < 50; i++) await createView(m2, { module: "directory.person", name: `p${i}`, query: {} });
    await expect(createView(m2, { module: "directory.person", name: "p50", query: {} })).rejects.toBeInstanceOf(ConflictError);
  }, 30_000);

  it("sharing needs views.view.share on every update; rename and share set updated_at and audit", async () => {
    const v = await createView(m1, { module: CO, name: "Shareable", query: {} });
    await expect(setViewShared(m1, { id: v.id, shared: true })).rejects.toBeInstanceOf(ForbiddenError);
    const mine = await createView(admin, { module: CO, name: "Admin view", query: {} });
    const before = (await withTenant(admin.tenantId, (tx) => tx.select().from(savedViews).where(eq(savedViews.id, mine.id))))[0]!;
    await new Promise((r) => setTimeout(r, 10));
    await setViewShared(admin, { id: mine.id, shared: true });
    await renameView(admin, { id: mine.id, name: "Admin renamed" });
    const after = (await withTenant(admin.tenantId, (tx) => tx.select().from(savedViews).where(eq(savedViews.id, mine.id))))[0]!;
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    // an admin who lost the share grant cannot keep sharing
    const noShare = { ...admin, grants: [{ permission: "directory.*", scope: "all" as const }] };
    await expect(setViewShared(noShare, { id: mine.id, shared: true })).rejects.toBeInstanceOf(ForbiddenError);
    await deleteView(admin, { id: mine.id });
    const rows = await withTenant(admin.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityId, mine.id)));
    expect(rows.map((r) => r.action).sort()).toEqual(["view.created", "view.deleted", "view.renamed", "view.shared"]);
  });
});

describe("saved views module re-check", () => {
  it("a caller with only company read gets NotFound on a person view", async () => {
    const v = await createView(m1, { module: "directory.person", name: "People mine", query: {} });
    const companyOnly = { ...m1, grants: [{ permission: "directory.company.read", scope: "all" as const }] };
    await expect(renameView(companyOnly, { id: v.id, name: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteView(companyOnly, { id: v.id })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("saved views cap race and error mapping", () => {
  it("8 parallel creates at 49 views: exactly one wins", async () => {
    await withTenant(m1.tenantId, (tx) =>
      tx.insert(savedViews).values(
        Array.from({ length: 49 }, (_, i) => ({ tenantId: m1.tenantId, ownerId: "vw-conc", module: CO, name: `seed${i}`, query: {} })),
      ),
    );
    // Warm 8 pool connections first, otherwise the first transaction can finish before the others connect and the race never happens.
    await Promise.all(Array.from({ length: 8 }, () => withTenant(m1.tenantId, (tx) => tx.execute(sql`select pg_sleep(0.2)`))));
    const c = mk("vw-conc", m1.tenantId, "member");
    const r = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => createView(c, { module: CO, name: `race-${i}`, query: {} })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r.filter((y): y is PromiseRejectedResult => y.status === "rejected")) {
      expect(x.reason).toBeInstanceOf(ConflictError);
      expect(x.reason.message).toBe("view_limit");
    }
  }, 30_000);

  it("guarded maps check violation 23514 to view_invalid (unit-level: zod blocks every input first)", async () => {
    const e = await guarded(Promise.reject(Object.assign(new Error("new row violates check constraint saved_views_name_chk"), { code: "23514" }))).catch((x) => x);
    expect(e).toBeInstanceOf(ConflictError);
    expect(e.message).toBe("view_invalid");
  });
});
