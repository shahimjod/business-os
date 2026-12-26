import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190d000-0000-7000-8000-0000000000a7";
const B = "0190d000-0000-7000-8000-0000000000b7";
const U = "usage-db-user";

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

const insert = (c: pg.PoolClient, tenant: string, action: string, used = 1) =>
  c.query(`insert into usage_counters (tenant_id, user_id, action, window_start, used) values ($1, $2, $3, now(), $4)`, [tenant, U, action, used]);

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'usage-test-a'), ('${B}', 'B', 'usage-test-b') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'usage-db@x.com') on conflict do nothing`);
  await asTenant(app, A, (c) => insert(c, A, "seed"));
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("usage_counters grants and policies", () => {
  it("holds one row per tenant, user and action", async () => {
    await expect(asTenant(app, A, (c) => insert(c, A, "seed"))).rejects.toThrow(/duplicate key/);
  });

  it("refuses a negative count", async () => {
    await expect(asTenant(app, A, (c) => insert(c, A, "negative", -1))).rejects.toThrow(/usage_counters_used_chk/);
  });

  it("another tenant can neither read nor change a counter", async () => {
    expect((await asTenant(app, B, (c) => c.query("select 1 from usage_counters"))).rowCount).toBe(0);
    expect((await asTenant(app, B, (c) => c.query("update usage_counters set used = 0"))).rowCount).toBe(0);
    await expect(asTenant(app, B, (c) => insert(c, A, "foreign"))).rejects.toThrow(/row-level security/);
  });

  it("the app cannot delete or truncate counters", async () => {
    await expect(asTenant(app, A, (c) => c.query("delete from usage_counters"))).rejects.toThrow(/permission denied/);
    await expect(asTenant(app, A, (c) => c.query("truncate usage_counters"))).rejects.toThrow(/permission denied/);
  });

  it("the worker has no access", async () => {
    for (const q of ["select 1 from usage_counters", "update usage_counters set used = 0", "delete from usage_counters", "truncate usage_counters"]) {
      await expect(worker.query(q), q).rejects.toThrow(/permission denied/);
    }
    await expect(asTenant(worker, A, (c) => insert(c, A, "worker"))).rejects.toThrow(/permission denied/);
  });
});
