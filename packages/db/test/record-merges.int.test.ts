import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190d000-0000-7000-8000-0000000000a8";
const B = "0190d000-0000-7000-8000-0000000000b8";
const U = "merges-db-user";
const KEPT = "0190d000-0000-7000-8000-0000000000d1";
const OTHER = "0190d000-0000-7000-8000-0000000000d3";
const MERGED = "0190d000-0000-7000-8000-0000000000d2";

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

const insert = (c: pg.PoolClient, o: { tenant?: string; kind?: string; kept?: string; merged?: string; moved?: string } = {}) =>
  c.query(
    "insert into record_merges (id, tenant_id, kind, kept_id, merged_id, merged_by, moved, filled) values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, '{}')",
    [o.tenant ?? A, o.kind ?? "company", o.kept ?? KEPT, o.merged ?? MERGED, U, o.moved ?? "{}"],
  );

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'merges-test-a'), ('${B}', 'B', 'merges-test-b') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'merges-db@x.com') on conflict do nothing`);
  await asTenant(app, A, (c) => insert(c));
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("record_merges", () => {
  it("holds one active merge per merged record; an undone one does not count", async () => {
    await expect(asTenant(app, A, (c) => insert(c))).rejects.toThrow(/record_merges_active_uq/);
    await asTenant(app, A, async (c) => {
      await c.query("update record_merges set undone_at = now()");
      await insert(c);
    });
  });

  it("refuses an unknown kind, a record merged into itself and a moved list that is no object", async () => {
    await expect(asTenant(app, A, (c) => insert(c, { kind: "deal" }))).rejects.toThrow(/record_merges_kind_chk/);
    await expect(asTenant(app, A, (c) => insert(c, { merged: KEPT }))).rejects.toThrow(/record_merges_distinct_chk/);
    await expect(asTenant(app, A, (c) => insert(c, { merged: OTHER, moved: "[]" }))).rejects.toThrow(/record_merges_json_chk/);
  });

  it("another tenant can neither read, change nor add rows", async () => {
    expect((await asTenant(app, B, (c) => c.query("select 1 from record_merges"))).rowCount).toBe(0);
    expect((await asTenant(app, B, (c) => c.query("update record_merges set undone_at = now()"))).rowCount).toBe(0);
    await expect(asTenant(app, B, (c) => insert(c, { merged: OTHER }))).rejects.toThrow(/row-level security/);
    expect((await app.query("select 1 from record_merges")).rowCount).toBe(0);
  });

  it("the app cannot delete or truncate; the worker only reads", async () => {
    for (const q of ["delete from record_merges", "truncate record_merges"]) {
      await expect(asTenant(app, A, (c) => c.query(q)), q).rejects.toThrow(/permission denied/);
      await expect(worker.query(q), q).rejects.toThrow(/permission denied/);
    }
    expect((await worker.query("select 1 from record_merges")).rowCount).toBeGreaterThan(0);
    await expect(worker.query("update record_merges set undone_at = now()")).rejects.toThrow(/permission denied/);
    await expect(asTenant(worker, A, (c) => insert(c, { merged: OTHER }))).rejects.toThrow(/permission denied/);
  });
});

describe("people email index", () => {
  it("is replaced by migration 0022 without a deadlock when a user saves a person meanwhile", async () => {
    // The statements of the file that touch people. They replace the index by one of the same name, so they can run again here.
    const statements = readFileSync(fileURLToPath(new URL("../drizzle/0022_record_merges.sql", import.meta.url)), "utf8")
      .split("--> statement-breakpoint")
      .filter((s) => /"people/.test(s));
    expect(statements.length).toBeGreaterThan(1);
    const person = await asTenant(app, A, async (c) =>
      (await c.query("insert into people (id, tenant_id, owner_id, first_name) values (gen_random_uuid(), $1, $2, 'P') returning id", [A, U])).rows[0].id as string,
    );
    const migration = await owner.connect();
    try {
      let migrated: Promise<unknown> | undefined;
      // What updatePerson does: lock the row, then write it.
      await asTenant(app, A, async (c) => {
        await c.query("select id from people where id = $1 for no key update", [person]);
        await migration.query("begin");
        migrated = (async () => {
          for (const s of statements) await migration.query(s);
          await migration.query("commit");
        })().then(
          () => "migrated",
          (e: unknown) => e,
        );
        const { rows } = await c.query("select pg_backend_pid() as pid");
        await expect.poll(async () => (await owner.query("select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [rows[0].pid])).rowCount).toBe(1);
        await c.query("update people set phone = '1' where id = $1", [person]);
      });
      expect(await migrated).toBe("migrated");
      const { rows } = await owner.query("select indexname, indexdef from pg_indexes where tablename = 'people' and indexname like '%email%'");
      expect(rows).toEqual([{ indexname: "people_tenant_email_idx", indexdef: expect.stringContaining("(tenant_id, email)") }]);
    } finally {
      await migration.query("rollback");
      migration.release();
      await asTenant(owner, A, (c) => c.query("delete from people where id = $1", [person]));
    }
  });

  it("serves an email lookup of the app role under RLS", async () => {
    // Enough rows and fresh statistics, so that the plan does not depend on what other test files left behind.
    await asTenant(owner, A, (c) =>
      c.query("insert into people (id, tenant_id, owner_id, first_name, email) select gen_random_uuid(), $1, $2, 'P', 'p' || g || '@x.com' from generate_series(1, 5000) g", [A, U]),
    );
    try {
      await owner.query("analyze people");
      const plan = await asTenant(app, A, async (c) =>
        (await c.query("explain (costs off) select email from people where email = any(array['p1@x.com','p2@x.com'])")).rows.map((r) => r["QUERY PLAN"]).join("\n"),
      );
      expect(plan).toMatch(/people_tenant_email_idx/);
      expect(plan).toMatch(/Index Cond: .*email = ANY/);
    } finally {
      await asTenant(owner, A, (c) => c.query("delete from people"));
    }
  });
});
