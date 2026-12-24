import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { allPermissions, can, defaultRoleGrants, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changedFields, getRecordTimeline } from "../src/timeline";
import { archiveCompany, createCompany, createPerson, updateCompany } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let member: RequestContext;
let other: RequestContext;
let adminsCompany: string;
let membersCompany: string;
let pagedPerson: string;
let twentyPerson: string;

const USERS = ["tl-owner", "tl-member", "tl-other"];
const mk = (userId: string, tenantId: string, role: "owner" | "member" | "viewer"): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds: [],
  via: "ui",
});
const ownScope = (ctx: RequestContext): RequestContext => ({
  ...ctx,
  grants: [{ permission: "directory.company.read", scope: "own" }, { permission: "directory.person.read", scope: "own" }],
});

// RLS needs app.tenant_id even for the owner role.
async function tenantQuery(tenantId: string, sql: string, extra: unknown[]) {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    await c.query(sql, [tenantId, ...extra]);
    await c.query("commit");
  } finally {
    c.release();
  }
}
const insertAudit = (tenantId: string, entityId: string, createdAt: string, before: unknown, after: unknown, action = "person.updated") =>
  tenantQuery(
    tenantId,
    `insert into audit_log (id, tenant_id, created_at, actor_user_id, via, action, entity_type, entity_id, before, after, ip, user_agent)
     values (gen_random_uuid(), $1, $2, 'tl-owner', 'ui', $3, 'person', $4, $5, $6, '10.0.0.1', 'secret-agent')`,
    [createdAt, action, entityId, JSON.stringify(before), JSON.stringify(after)],
  );

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, $2, $3) on conflict do nothing`, [u, `Name ${u}`, `${u}@x.com`]);
  const a = await createOrganization({ userId: "tl-owner", name: "TL A" });
  const b = await createOrganization({ userId: "tl-other", name: "TL B" });
  await tenantQuery(a.tenantId, "insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, 'tl-member')", []);
  admin = mk("tl-owner", a.tenantId, "owner");
  member = mk("tl-member", a.tenantId, "member");
  other = mk("tl-other", b.tenantId, "owner");

  const c = await createCompany(admin, { name: "Acme", domain: "acme.test" });
  await updateCompany(admin, { id: c.id, name: "Acme Ltd" });
  await archiveCompany(admin, { id: c.id });
  adminsCompany = c.id;
  membersCompany = (await createCompany(member, { name: "Mine" })).id;

  pagedPerson = (await createPerson(admin, { firstName: "Pat" })).id;
  // 25 updates sharing one timestamp (older than the create): paging must stay stable on the id tie-break.
  for (let i = 0; i < 25; i++) await insertAudit(a.tenantId, pagedPerson, "2026-01-01T00:00:00.123456Z", { firstName: `P${i}` }, { firstName: `P${i + 1}` });
  twentyPerson = (await createPerson(admin, { firstName: "Tw" })).id;
  for (let i = 0; i < 19; i++) await insertAudit(a.tenantId, twentyPerson, "2026-01-01T00:00:00Z", { firstName: `T${i}` }, { firstName: `T${i + 1}` });
  await insertAudit(
    a.tenantId,
    pagedPerson,
    "2025-12-31T00:00:00Z",
    { id: "x", tenantId: "t", updatedAt: "1", customFields: { tier: "gold", size: 3, gone: true } },
    { id: "x", tenantId: "t", updatedAt: "2", customFields: { tier: "silver", size: 3, added: 1 } },
  );
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("org.audit.values", () => {
  it("is registered, held by owner/admin, never by member/viewer defaults", () => {
    expect(allPermissions()).toContain("org.audit.values");
    for (const r of ["member", "viewer"] as const) expect(can(defaultRoleGrants(r), "org.audit.values")).toBeNull();
    for (const r of ["owner", "admin"] as const) expect(can(defaultRoleGrants(r), "org.audit.values")).toBe("all");
  });
});

describe("changedFields", () => {
  it("ignores key order inside nested values", () => {
    const before = { address: { city: "Oslo", zip: "0150" }, customFields: { geo: { lat: 1, lng: 2 } } };
    const after = { address: { zip: "0150", city: "Oslo" }, customFields: { geo: { lng: 2, lat: 1 } } };
    expect(changedFields(before, after)).toEqual([]);
    expect(changedFields(before, { ...after, address: { zip: "0151", city: "Oslo" } })).toEqual(["address"]);
  });
});

describe("getRecordTimeline", () => {
  it("admin sees newest-first entries with actor, changed fields and values", async () => {
    const { items, nextCursor } = await getRecordTimeline(admin, { entityType: "company", entityId: adminsCompany });
    expect(nextCursor).toBeNull();
    expect(items.map((i) => i.action)).toEqual(["company.archived", "company.updated", "company.created"]);
    expect(items.every((i) => i.actorName === "Name tl-owner" && i.via === "ui" && i.createdAt instanceof Date)).toBe(true);
    expect(items[0]!.changedFields).toEqual(["archivedAt"]);
    expect(items[1]!.changedFields).toEqual(["name"]);
    expect(items[2]!.changedFields).toEqual(expect.arrayContaining(["createdAt", "domain", "name", "ownerId"]));
    expect(items[2]!.changedFields).not.toEqual(expect.arrayContaining(["id"]));
    expect(items[2]!.changedFields.some((f) => ["id", "tenantId", "updatedAt"].includes(f))).toBe(false);
    expect(items[1]).toMatchObject({ before: { name: "Acme" }, after: { name: "Acme Ltd" } });
    expect(items[2]!.before).toBeNull();
  });

  it("member sees field names but no before/after properties", async () => {
    const { items } = await getRecordTimeline(member, { entityType: "company", entityId: adminsCompany });
    expect(items).toHaveLength(3);
    expect(items[1]!.changedFields).toEqual(["name"]);
    for (const i of items) {
      expect(i).not.toHaveProperty("before");
      expect(i).not.toHaveProperty("after");
    }
  });

  it("never returns ip or userAgent", async () => {
    const { items } = await getRecordTimeline(admin, { entityType: "person", entityId: pagedPerson });
    for (const i of items) {
      expect(i).not.toHaveProperty("ip");
      expect(i).not.toHaveProperty("userAgent");
      expect(JSON.stringify(i)).not.toMatch(/10\.0\.0\.1|secret-agent/);
    }
  });

  it("scope own cannot read another owner's record timeline", async () => {
    await expect(getRecordTimeline(ownScope(member), { entityType: "company", entityId: adminsCompany })).rejects.toBeInstanceOf(NotFoundError);
    const own = await getRecordTimeline(ownScope(member), { entityType: "company", entityId: membersCompany });
    expect(own.items.map((i) => i.action)).toEqual(["company.created"]);
  });

  it("without the read permission is NotFound, not Forbidden", async () => {
    await expect(getRecordTimeline({ ...admin, grants: [] }, { entityType: "company", entityId: adminsCompany })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getRecordTimeline({ ...admin, grants: [{ permission: "directory.company.read", scope: "all" }] }, { entityType: "person", entityId: pagedPerson })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("another tenant's entity id is NotFound", async () => {
    await expect(getRecordTimeline(other, { entityType: "company", entityId: adminsCompany })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getRecordTimeline(admin, { entityType: "company", entityId: "00000000-0000-7000-8000-000000000000" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("does not mix entity types sharing the id", async () => {
    await expect(getRecordTimeline(admin, { entityType: "person", entityId: adminsCompany })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("pages 20 then the rest with a stable order on tied timestamps", async () => {
    const p1 = await getRecordTimeline(admin, { entityType: "person", entityId: pagedPerson });
    expect(p1.items).toHaveLength(20);
    expect(p1.items[0]!.action).toBe("person.created");
    expect(p1.nextCursor).toEqual(expect.any(String));
    const p2 = await getRecordTimeline(admin, { entityType: "person", entityId: pagedPerson, cursor: p1.nextCursor! });
    expect(p2.items).toHaveLength(7);
    expect(p2.nextCursor).toBeNull();
    const ids = [...p1.items, ...p2.items].map((i) => i.id);
    expect(new Set(ids).size).toBe(27);
    const tied = [...p1.items, ...p2.items].slice(1, 26).map((i) => i.id);
    expect(tied).toEqual([...tied].sort().reverse());
    expect(p2.items.at(-1)!.changedFields).toEqual(["customFields.added", "customFields.gone", "customFields.tier"]);
  });

  it("exactly 20 entries is one page with no cursor", async () => {
    const p = await getRecordTimeline(admin, { entityType: "person", entityId: twentyPerson });
    expect(p.items).toHaveLength(20);
    expect(p.nextCursor).toBeNull();
  });

  it("rejects a cursor longer than 256 characters even when it decodes", async () => {
    const { nextCursor } = await getRecordTimeline(admin, { entityType: "person", entityId: pagedPerson });
    const [ts, id] = JSON.parse(Buffer.from(nextCursor!, "base64url").toString()) as string[];
    const cursor = Buffer.from(`["${ts}", "${id}"${" ".repeat(300)}]`).toString("base64url");
    await expect(getRecordTimeline(admin, { entityType: "person", entityId: pagedPerson, cursor })).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects an invalid cursor and bad input with ValidationError", async () => {
    for (const cursor of ["nope", Buffer.from('["x","y"]').toString("base64url"), Buffer.from("{}").toString("base64url"), Buffer.from('["0000-01-01T00:00:00Z","0190f100-0000-7000-8000-00000000000a"]').toString("base64url")]) {
      await expect(getRecordTimeline(admin, { entityType: "person", entityId: pagedPerson, cursor })).rejects.toBeInstanceOf(ValidationError);
    }
    await expect(getRecordTimeline(admin, { entityType: "deal", entityId: pagedPerson })).rejects.toBeInstanceOf(ValidationError);
    await expect(getRecordTimeline(admin, { entityType: "person", entityId: "not-a-uuid" })).rejects.toBeInstanceOf(ValidationError);
  });
});
