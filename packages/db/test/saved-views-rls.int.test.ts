import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190d000-0000-7000-8000-0000000000a6";
const B = "0190d000-0000-7000-8000-0000000000b6";
const U = "views-db-user";

let owner: pg.Pool;
let app: pg.Pool;
let worker: pg.Pool;

async function asTenant<T>(pool: pg.Pool, tenantId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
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

const insert = (c: pg.PoolClient, tenant: string, name: string, module = "directory.company", query = "{}") =>
  c.query(`insert into saved_views (id, tenant_id, owner_id, module, name, query) values (gen_random_uuid(), $1, $2, $3, $4, $5::jsonb)`, [tenant, U, module, name, query]);

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'views-test-a'), ('${B}', 'B', 'views-test-b') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'views-db@x.com') on conflict do nothing`);
  await asTenant(app, A, (c) => insert(c, A, "Mine"));
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("saved_views", () => {
  it("saved_views is tenant isolated", async () => {
    expect(await asTenant(app, A, async (c) => (await c.query("select 1 from saved_views")).rowCount)).toBe(1);
    expect(await asTenant(app, B, async (c) => (await c.query("select 1 from saved_views")).rowCount)).toBe(0);
    await expect(asTenant(app, B, (c) => insert(c, A, "Cross"))).rejects.toThrow(/row-level security/);
  });

  it("enforces module, name length, query size and per-owner unique lower(name)", async () => {
    await expect(asTenant(app, A, (c) => insert(c, A, "x", "crm.deal"))).rejects.toThrow(/saved_views_module_chk/);
    await expect(asTenant(app, A, (c) => insert(c, A, ""))).rejects.toThrow(/saved_views_name_chk/);
    await expect(asTenant(app, A, (c) => insert(c, A, "n".repeat(81)))).rejects.toThrow(/saved_views_name_chk/);
    await expect(asTenant(app, A, (c) => insert(c, A, "big", "directory.company", JSON.stringify({ k: "x".repeat(5000) })))).rejects.toThrow(/saved_views_query_size_chk/);
    await expect(asTenant(app, A, (c) => insert(c, A, "MINE"))).rejects.toThrow(/saved_views_owner_name_uq/);
  });

  it("worker cannot write", async () => {
    await expect(asTenant(worker, A, (c) => insert(c, A, "w"))).rejects.toThrow(/permission denied/);
  });
});

describe("saved_views owner", () => {
  it("rejects an unknown owner_id", async () => {
    await expect(
      asTenant(app, A, (c) => c.query(`insert into saved_views (id, tenant_id, owner_id, module, name, query) values (gen_random_uuid(), $1, 'no-such-user', 'directory.company', 'ghost', '{}')`, [A])),
    ).rejects.toThrow(/saved_views_owner_id_user_id_fk/);
  });
});

describe("saved_views write isolation", () => {
  it("other tenant cannot update or delete; tenant_id cannot move; query must be an object", async () => {
    expect(await asTenant(app, B, async (c) => (await c.query(`update saved_views set name = 'hacked'`)).rowCount)).toBe(0);
    expect(await asTenant(app, B, async (c) => (await c.query(`delete from saved_views`)).rowCount)).toBe(0);
    expect(await asTenant(app, A, async (c) => (await c.query(`select 1 from saved_views where name = 'Mine'`)).rowCount)).toBe(1);
    await expect(asTenant(app, A, (c) => c.query(`update saved_views set tenant_id = $1`, [B]))).rejects.toThrow(/row-level security/);
    await expect(asTenant(app, A, (c) => insert(c, A, "arr", "directory.company", "[]"))).rejects.toThrow(/saved_views_query_object_chk/);
  });
});

describe("saved_views user cascade", () => {
  it("deleting the owner user deletes their views", async () => {
    const T = "views-cascade-user";
    await owner.query(`insert into "user" (id, name, email) values ($1, 'u', 'views-cascade@x.com') on conflict do nothing`, [T]);
    await asTenant(app, A, (c) => c.query(`insert into saved_views (id, tenant_id, owner_id, module, name, query) values (gen_random_uuid(), $1, $2, 'directory.company', 'gone', '{}')`, [A, T]));
    await owner.query(`delete from "user" where id = $1`, [T]);
    expect(await asTenant(app, A, async (c) => (await c.query(`select 1 from saved_views where owner_id = $1`, [T])).rowCount)).toBe(0);
  });
});
