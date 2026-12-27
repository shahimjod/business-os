import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/migrate";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const url = process.env.DATABASE_URL_TEST_OWNER!;
const A = "0190d000-0000-7000-8000-0000000000a9";
const U = "migrate-db-user";
let owner: pg.Pool;
let app: pg.Pool;

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: url });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'migrate-test-a') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'migrate-db@x.com') on conflict do nothing`);
});

afterAll(async () => {
  await owner.end();
  await app.end();
});

/** Every tenant table with its settings and policy, as the catalog has them. */
const security = async () =>
  (
    await owner.query(`select c.relname, c.relrowsecurity, c.relforcerowsecurity, p.permissive, p.roles::text, p.cmd, p.qual, p.with_check
      from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
      left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'tenant_isolation'
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`)
  ).rows;

/** A migration folder with one migration, newer than every real one; the real journal is as before afterwards. */
async function withMigration<T>(sql: string, fn: (migrationsFolder: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), "orbit-migrate-"));
  mkdirSync(join(folder, "meta"));
  const when = 32_503_680_000_000; // year 3000
  writeFileSync(join(folder, "meta", "_journal.json"), JSON.stringify({ entries: [{ idx: 0, when, tag: "probe", breakpoints: true }] }));
  writeFileSync(join(folder, "probe.sql"), sql);
  try {
    return await fn(folder);
  } finally {
    await owner.query("drop table if exists zz_probe");
    await owner.query("delete from drizzle.__drizzle_migrations where created_at = $1", [when]);
    rmSync(folder, { recursive: true });
  }
}

describe("migrate", () => {
  it("without anything to do, neither waits for nor deadlocks with a user who saves a record", async () => {
    const c = await app.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.tenant_id', $1, true)", [A]);
      await c.query("insert into companies (id, tenant_id, owner_id, name) values (gen_random_uuid(), $1, $2, 'C')", [A, U]);
      let settled = false;
      const migrated = migrate({ url }).then(
        () => "migrated",
        (e: unknown) => e,
      ).finally(() => (settled = true));
      const { rows } = await c.query("select pg_backend_pid() as pid");
      await expect
        .poll(async () => settled || (await owner.query("select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [rows[0].pid])).rowCount === 1, { timeout: 4_000 })
        .toBe(true);
      // The audit row comes last in every service.
      await c.query("insert into audit_log (id, tenant_id, via, action, entity_type, entity_id) values (gen_random_uuid(), $1, 'system', 'a', 'e', $1)", [A]);
      expect(await migrated).toBe("migrated");
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("repairs a tenant table whose row security or policy was changed", async () => {
    const before = await security();
    expect(before.length).toBeGreaterThan(15);
    const policy = "create policy tenant_isolation on companies";
    const right = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid";
    for (const damage of [
      "alter table companies disable row level security",
      "alter table companies no force row level security",
      "drop policy tenant_isolation on companies",
      `drop policy tenant_isolation on companies; ${policy} using (true) with check (${right})`,
      `drop policy tenant_isolation on companies; ${policy} using (${right}) with check (true)`,
      `drop policy tenant_isolation on companies; ${policy} using (${right})`,
      `drop policy tenant_isolation on companies; ${policy} for select using (${right})`,
      `drop policy tenant_isolation on companies; ${policy} to orbit_worker using (${right}) with check (${right})`,
      `drop policy tenant_isolation on companies; ${policy} as restrictive using (${right}) with check (${right})`,
    ]) {
      await owner.query(damage);
      expect(await security(), damage).not.toEqual(before);
      await migrate({ url });
      expect(await security(), damage).toEqual(before);
    }
  });

  it("commits a new tenant table only together with its forced row security", async () => {
    await withMigration("create table zz_probe (tenant_id uuid not null)", async (migrationsFolder) => {
      await migrate({ url, migrationsFolder });
      expect((await security()).find((t) => t.relname === "zz_probe")).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true, cmd: "ALL" });
    });
    // Stopped between the table and its policy (here by a column type that the policy cannot compare): the table must not remain.
    await withMigration("create table zz_probe (tenant_id text not null)", async (migrationsFolder) => {
      await expect(migrate({ url, migrationsFolder })).rejects.toThrow();
      expect((await owner.query("select to_regclass('public.zz_probe') as t")).rows[0].t).toBeNull();
    });
  });
});
