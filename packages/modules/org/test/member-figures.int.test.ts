import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrganization } from "../src/service";
import { getMemberFigures } from "../src/members/figures";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext;
let other: RequestContext;

const mk = (userId: string, tenantId: string): RequestContext => ({ userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" });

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
  for (const u of ["mf-owner", "mf-old", "mf-gone", "mf-new", "mf-other"])
    await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "mf-owner", name: "MF A" });
  const b = await createOrganization({ userId: "mf-other", name: "MF B" });
  const add = (user: string, status: string, days: number) =>
    tenantInsert(
      a.tenantId,
      "insert into memberships (id, tenant_id, user_id, status, created_at) values (gen_random_uuid(), $1, $2, $3, now() - make_interval(days => $4))",
      [user, status, days],
    );
  await add("mf-old", "active", 8);
  await add("mf-gone", "removed", 20);
  await add("mf-new", "active", 0);
  admin = mk("mf-owner", a.tenantId);
  other = mk("mf-other", b.tenantId);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("getMemberFigures", () => {
  it("counts active members only, per tenant", async () => {
    // owner (today) + mf-new now; only mf-old existed a week ago.
    expect(await getMemberFigures(admin)).toEqual({ now: 3, weekAgo: 1 });
    expect(await getMemberFigures(other)).toEqual({ now: 1, weekAgo: 0 });
  });

  it("returns null without org.member.read", async () => {
    expect(await getMemberFigures({ ...admin, grants: [] })).toBeNull();
  });
});
