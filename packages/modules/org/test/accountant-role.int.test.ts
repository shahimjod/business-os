import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type Grant } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrganization } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

// The last statement of 0024, after the hand-written "-- Accountant role" marker.
const migration = readFileSync(fileURLToPath(new URL("../../../db/drizzle/0024_finance_books.sql", import.meta.url)), "utf8");
const BACKFILL = migration.slice(migration.indexOf("-- Accountant role"));
const U = "accountant-user";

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
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

/** The tenant's roles with their grants. The tenant filter is needed: orbit_owner reads the roles of every tenant. */
const rolesOf = (tenantId: string) =>
  asTenant(tenantId, async (c) => {
    const { rows } = await c.query<{ key: string; name: string; is_system: boolean; grants: Grant[] }>(
      `select r.key, r.name, r.is_system, coalesce(json_agg(json_build_object('permission', p.permission, 'scope', p.scope)) filter (where p.id is not null), '[]') as grants
       from roles r left join role_permissions p on p.role_id = r.id where r.tenant_id = $1 group by r.id order by r.key, r.is_system`,
      [tenantId],
    );
    return rows.map((r) => ({ ...r, grants: sorted(r.grants) }));
  });
const sorted = (g: Grant[]) => [...g].sort((x, y) => (x.permission < y.permission ? -1 : 1));

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'U', 'accountant@x.com')`);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("the Accountant role", () => {
  const expected = () => ({ key: "accountant", name: "Accountant", is_system: true, grants: sorted(defaultRoleGrants("accountant")) });

  it("belongs to a new organization", async () => {
    const { tenantId } = await createOrganization({ userId: U, name: "Accountant New" });
    const roles = await rolesOf(tenantId);
    expect(roles).toHaveLength(5);
    expect(roles.find((r) => r.key === "accountant")).toEqual(expected());
  });

  it("is added once to every existing tenant by 0024, also when it runs twice, and nothing else changes", async () => {
    expect(BACKFILL).toMatch(/^-- Accountant role[\s\S]*DO \$\$[\s\S]*END \$\$;\s*$/);
    const ids: string[] = [];
    for (const name of ["Accountant Old 1", "Accountant Old 2"]) ids.push((await createOrganization({ userId: U, name })).tenantId);
    // As before 0024. The second tenant has an own role of the same name.
    for (const id of ids) await asTenant(id, (c) => c.query("delete from roles where tenant_id = $1 and key = 'accountant'", [id]));
    await asTenant(ids[1]!, (c) => c.query("insert into roles (id, tenant_id, name, key) values (gen_random_uuid(), $1, 'Accountant', 'custom')", [ids[1]]));
    const before = await Promise.all(ids.map(rolesOf));
    expect(before.map((r) => r.length)).toEqual([4, 5]);

    await owner.query(BACKFILL);
    const once = await Promise.all(ids.map(rolesOf));
    for (const [i, roles] of once.entries()) {
      expect(roles.filter((r) => r.key === "accountant")).toEqual([expected()]);
      expect(roles.filter((r) => r.key !== "accountant")).toEqual(before[i]);
    }

    await owner.query(BACKFILL);
    expect(await Promise.all(ids.map(rolesOf))).toEqual(once);
  });
});
