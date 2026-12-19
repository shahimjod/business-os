import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190f000-0000-7000-8000-00000000000a";
const B = "0190f000-0000-7000-8000-00000000000b";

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

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'cfdb-a'), ('${B}', 'B', 'cfdb-b') on conflict do nothing`);
  await asTenant(app, A, (c) =>
    c.query(`insert into field_definitions (id, tenant_id, object_type, key, label, type) values (gen_random_uuid(), $1, 'company', 'tier', 'Tier', 'text')`, [A]),
  );
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("field_definitions (0015)", () => {
  it("has the new columns with defaults", async () => {
    const row = await asTenant(app, A, async (c) => (await c.query("select help_text, position, archived_at, updated_at from field_definitions")).rows[0]);
    expect(row).toMatchObject({ help_text: null, position: 0, archived_at: null });
    expect(row.updated_at).toBeInstanceOf(Date);
  });

  it("has RLS enabled and forced, isolating tenants", async () => {
    const { rows } = await owner.query("select 1 from pg_class where relname = 'field_definitions' and relrowsecurity and relforcerowsecurity");
    expect(rows).toHaveLength(1);
    expect(await asTenant(app, B, async (c) => (await c.query("select count(*)::int as n from field_definitions")).rows[0].n)).toBe(0);
    await expect(
      asTenant(app, B, (c) =>
        c.query(`insert into field_definitions (id, tenant_id, object_type, key, label, type) values (gen_random_uuid(), $1, 'company', 'x', 'X', 'text')`, [A]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("orbit_app can select/insert/update but not delete", async () => {
    await asTenant(app, A, async (c) => {
      await c.query("update field_definitions set label = 'Tier!' where key = 'tier'");
      await expect(c.query("delete from field_definitions where false")).rejects.toThrow(/permission denied/);
    });
  });

  it("orbit_worker can only select", async () => {
    expect((await worker.query("select count(*)::int as n from field_definitions")).rows[0].n).toBeGreaterThanOrEqual(1);
    await expect(worker.query("delete from field_definitions where false")).rejects.toThrow(/permission denied/);
    await expect(worker.query("update field_definitions set label = label where false")).rejects.toThrow(/permission denied/);
    await expect(worker.query("insert into field_definitions select * from field_definitions where false")).rejects.toThrow(/permission denied/);
  });
});
