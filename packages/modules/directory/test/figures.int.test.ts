import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDirectoryFigures } from "../src/figures";
import { archiveCompany, createCompany, createPerson } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let member: RequestContext;
let other: RequestContext;
let nobody: RequestContext;

const USERS = ["fig-owner", "fig-member", "fig-other"];
const mk = (userId: string, tenantId: string, role: "owner" | "member" | "viewer"): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds: [],
  via: "ui",
});
const daysAgo = (table: "companies" | "people", id: string, col: "created_at" | "archived_at", days: number) =>
  tenantInsert(admin.tenantId, `update ${table} set ${col} = now() - make_interval(days => $3) where tenant_id = $1 and id = $2`, [id, days]);

// memberships RLS needs app.tenant_id even for the owner role.
async function tenantInsert(tenantId: string, sql: string, extra: unknown[]) {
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

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "fig-owner", name: "Fig A" });
  const b = await createOrganization({ userId: "fig-other", name: "Fig B" });
  await tenantInsert(a.tenantId, "insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, 'fig-member')", []);
  admin = mk("fig-owner", a.tenantId, "owner");
  member = mk("fig-member", a.tenantId, "member");
  other = mk("fig-other", b.tenantId, "owner");
  nobody = { ...admin, grants: [] };

  await createCompany(admin, { name: "Today" });
  const old = await createCompany(admin, { name: "Old" });
  await daysAgo("companies", old.id, "created_at", 8);
  const gone = await createCompany(admin, { name: "Archived 3d ago" });
  await daysAgo("companies", gone.id, "created_at", 20);
  await archiveCompany(admin, { id: gone.id });
  await daysAgo("companies", gone.id, "archived_at", 3);
  const longGone = await createCompany(admin, { name: "Archived 10d ago" });
  await daysAgo("companies", longGone.id, "created_at", 30);
  await archiveCompany(admin, { id: longGone.id });
  await daysAgo("companies", longGone.id, "archived_at", 10);
  await createCompany(member, { name: "Members own" });
  await createPerson(admin, { firstName: "Ann" });
  await createPerson(member, { firstName: "Bo" });
  await createCompany(other, { name: "Other tenant" });
  await createPerson(other, { firstName: "Zed" });
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("getDirectoryFigures", () => {
  it("scope all counts every record in the tenant, never another tenant's", async () => {
    // now: Today, Old, Members own. weekAgo: Old, Archived 3d ago (not today's, not archived 10d ago).
    expect(await getDirectoryFigures(admin)).toEqual({ companies: { now: 3, weekAgo: 2 }, people: { now: 2, weekAgo: 0 } });
    expect(await getDirectoryFigures(other)).toEqual({ companies: { now: 1, weekAgo: 0 }, people: { now: 1, weekAgo: 0 } });
  });

  it("scope own counts only the caller's records", async () => {
    const f = await getDirectoryFigures({ ...member, grants: [{ permission: "directory.company.read", scope: "own" }, { permission: "directory.person.read", scope: "own" }] });
    expect(f).toEqual({ companies: { now: 1, weekAgo: 0 }, people: { now: 1, weekAgo: 0 } });
  });

  it("scope team counts the caller's and teammates' records", async () => {
    const grants = [{ permission: "directory.company.read", scope: "team" as const }, { permission: "directory.person.read", scope: "team" as const }];
    // teammate = fig-owner: Today, Old, Archived 3d ago (weekAgo) + member's own company; both people.
    expect(await getDirectoryFigures({ ...member, grants, teamUserIds: ["fig-owner"] })).toEqual({ companies: { now: 3, weekAgo: 2 }, people: { now: 2, weekAgo: 0 } });
  });

  it("returns null per figure without the read permission", async () => {
    expect(await getDirectoryFigures(nobody)).toEqual({ companies: null, people: null });
    const f = await getDirectoryFigures({ ...admin, grants: [{ permission: "directory.person.read", scope: "all" }] });
    expect(f.companies).toBeNull();
    expect(f.people).toEqual({ now: 2, weekAgo: 0 });
  });
});
