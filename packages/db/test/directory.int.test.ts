import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190d000-0000-7000-8000-00000000000a";
const B = "0190d000-0000-7000-8000-00000000000b";
const U = "dir-db-user";
const CO = "0190d000-0000-7000-8000-0000000000c1";
const PE = "0190d000-0000-7000-8000-0000000000c2";

let owner: pg.Pool;
let app: pg.Pool;
let worker: pg.Pool;

/** Runs fn in one transaction with app.tenant_id set, as the given pool's role. */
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

const n = async (c: pg.PoolClient, table: string) => (await c.query(`select count(*)::int as n from ${table}`)).rows[0].n as number;

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'dirdb-test-a'), ('${B}', 'B', 'dirdb-test-b') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'dir-db@x.com') on conflict do nothing`);
  await asTenant(app, A, async (c) => {
    await c.query(`insert into companies (id, tenant_id, owner_id, name, domain) values ($1, $2, $3, 'Acme', 'acme.com')`, [CO, A, U]);
    await c.query(`insert into people (id, tenant_id, owner_id, first_name, email, company_id) values ($1, $2, $3, 'Ann', 'ann@acme.com', $4)`, [PE, A, U, CO]);
  });
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("directory tables", () => {
  it("have RLS enabled and forced", async () => {
    const { rows } = await owner.query(
      "select relname from pg_class where relname in ('companies','people') and relrowsecurity and relforcerowsecurity order by 1",
    );
    expect(rows.map((r) => r.relname)).toEqual(["companies", "people"]);
  });

  it("isolate tenants: B sees nothing, A sees its rows, no context sees nothing", async () => {
    for (const t of ["companies", "people"]) {
      expect(await asTenant(app, B, (c) => n(c, t)), t).toBe(0);
      expect(await asTenant(app, A, (c) => n(c, t)), t).toBe(1);
      expect((await app.query(`select count(*)::int as n from ${t}`)).rows[0].n, t).toBe(0);
    }
  });

  it("reject inserting a row for another tenant", async () => {
    await expect(
      asTenant(app, B, (c) => c.query(`insert into companies (id, tenant_id, owner_id, name) values (gen_random_uuid(), $1, $2, 'x')`, [A, U])),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asTenant(app, B, (c) => c.query(`insert into people (id, tenant_id, owner_id, first_name) values (gen_random_uuid(), $1, $2, 'x')`, [A, U])),
    ).rejects.toThrow(/row-level security/);
  });

  it("defaults custom_fields to {} and timestamps to now", async () => {
    const row = await asTenant(app, A, async (c) => (await c.query("select custom_fields, created_at, updated_at, archived_at from companies")).rows[0]);
    expect(row.custom_fields).toEqual({});
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.updated_at).toBeInstanceOf(Date);
    expect(row.archived_at).toBeNull();
  });

  it("have the planned indexes", async () => {
    const { rows } = await owner.query("select indexname from pg_indexes where tablename in ('companies','people') order by 1");
    expect(rows.map((r) => r.indexname)).toEqual(
      expect.arrayContaining([
        "companies_tenant_name_key_idx", "companies_tenant_created_idx", "companies_tenant_domain_idx", "companies_tenant_owner_idx",
        "people_tenant_email_idx", "people_tenant_company_idx", "people_tenant_name_key_idx", "people_tenant_created_idx", "people_tenant_owner_idx",
      ]),
    );
  });

  it("composite FK rejects a person linked to another tenant's company, even for orbit_owner", async () => {
    // FK checks bypass RLS, so only the (tenant_id, company_id) FK stops this.
    for (const pool of [app, owner]) {
      await expect(
        asTenant(pool, B, (c) =>
          c.query(`insert into people (id, tenant_id, owner_id, first_name, company_id) values (gen_random_uuid(), $1, $2, 'x', $3)`, [B, U, CO]),
        ),
      ).rejects.toThrow(/people_tenant_company_fk/);
    }
  });

  it("deleting a company nulls only people.company_id, keeping tenant_id", async () => {
    const tmp = "0190d000-0000-7000-8000-0000000000c3";
    const pid = await asTenant(owner, A, async (c) => {
      await c.query(`insert into companies (id, tenant_id, owner_id, name) values ($1, $2, $3, 'Tmp')`, [tmp, A, U]);
      const { rows } = await c.query(`insert into people (id, tenant_id, owner_id, first_name, company_id) values (gen_random_uuid(), $1, $2, 'T', $3) returning id`, [A, U, tmp]);
      await c.query("delete from companies where id = $1", [tmp]);
      return rows[0].id as string;
    });
    const row = await asTenant(owner, A, async (c) => (await c.query("select tenant_id, company_id from people where id = $1", [pid])).rows[0]);
    expect(row).toEqual({ tenant_id: A, company_id: null });
  });
});

describe("directory grants", () => {
  it("orbit_app can select/insert/update but not delete", async () => {
    await asTenant(app, A, async (c) => {
      await c.query("update companies set industry = 'x' where id = $1", [CO]);
      await expect(c.query("delete from people where false")).rejects.toThrow(/permission denied/);
    });
    await expect(app.query("delete from companies where false")).rejects.toThrow(/permission denied/);
  });

  it("orbit_worker can only select", async () => {
    expect((await worker.query("select count(*)::int as n from companies")).rows[0].n).toBeGreaterThanOrEqual(1);
    for (const t of ["companies", "people"]) {
      await expect(worker.query(`delete from ${t} where false`), t).rejects.toThrow(/permission denied/);
      await expect(worker.query(`update ${t} set owner_id = owner_id where false`), t).rejects.toThrow(/permission denied/);
      await expect(worker.query(`insert into ${t} (id, tenant_id, owner_id, ${t === "companies" ? "name" : "first_name"}) select id, tenant_id, owner_id, ${t === "companies" ? "name" : "first_name"} from ${t} where false`), t).rejects.toThrow(/permission denied/);
    }
  });
});
