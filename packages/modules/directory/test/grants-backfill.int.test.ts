import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompany, listCompanies } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

const BACKFILL = readFileSync(fileURLToPath(new URL("../../../db/drizzle/0014_directory_grants.sql", import.meta.url)), "utf8");

let owner: pg.Pool;
let db: Db;

async function asTenant<T>(tenantId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } finally {
    c.release();
  }
}

/** Stored grants of a system role, as the web request context loads them. */
const storedGrants = (tenantId: string, key: string) =>
  asTenant(tenantId, async (c) =>
    (
      await c.query<Grant>(
        "select rp.permission, rp.scope from role_permissions rp join roles r on r.id = rp.role_id where r.key = $1 and r.is_system order by 1",
        [key],
      )
    ).rows,
  );
const directoryOnly = (g: Grant[]) => g.filter((x) => x.permission.startsWith("directory.")).sort((a, b) => a.permission.localeCompare(b.permission));

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["bf-owner", "bf-member"]) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("directory grants", () => {
  it("a newly signed-up tenant gets them from defaultRoleGrants", async () => {
    const { tenantId } = await createOrganization({ userId: "bf-owner", name: "BF New" });
    for (const key of ["member", "viewer"] as const) {
      expect(directoryOnly(await storedGrants(tenantId, key))).toEqual(directoryOnly(defaultRoleGrants(key)));
    }
  });

  it("backfill restores them for a pre-existing tenant, idempotently, and a Member can then use Directory", async () => {
    const { tenantId } = await createOrganization({ userId: "bf-owner", name: "BF Old" });
    await asTenant(tenantId, (c) => c.query("delete from role_permissions where permission like 'directory.%'"));
    expect(directoryOnly(await storedGrants(tenantId, "member"))).toEqual([]);
    const before = await storedGrants(tenantId, "owner");

    await owner.query(BACKFILL);
    await owner.query(BACKFILL); // idempotent

    for (const key of ["member", "viewer"] as const) {
      expect(directoryOnly(await storedGrants(tenantId, key)), key).toEqual(directoryOnly(defaultRoleGrants(key)));
    }
    expect(await storedGrants(tenantId, "owner")).toEqual(before);

    const member: RequestContext = { userId: "bf-member", tenantId, grants: await storedGrants(tenantId, "member"), teamUserIds: [], via: "ui" };
    const c = await createCompany(member, { name: "Backfilled Co" });
    expect((await listCompanies(member, {})).items.map((x) => x.id)).toContain(c.id);
  });
});
