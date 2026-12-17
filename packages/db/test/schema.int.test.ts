import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const TENANT_TABLES = [
  "memberships", "roles", "role_permissions", "membership_roles", "teams", "team_members",
  "invitations", "audit_log", "outbox_events", "activities", "field_definitions",
  "tenant_currencies", "tax_rates",
];

let owner: pg.Pool;
let app: pg.Pool;
beforeAll(() => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
});
afterAll(async () => {
  await owner.end();
  await app.end();
});

describe("core schema", () => {
  it("has every tenant table with tenant_id", async () => {
    const { rows } = await owner.query(
      "select table_name from information_schema.columns where column_name='tenant_id' and table_schema='public'",
    );
    expect(rows.map((r) => r.table_name)).toEqual(expect.arrayContaining(TENANT_TABLES));
  });

  it("seeds currencies with exponents", async () => {
    const { rows } = await owner.query("select code, exponent from currencies where code in ('JPY','KWD','USD')");
    const m = Object.fromEntries(rows.map((r) => [r.code, r.exponent]));
    expect(m).toEqual({ JPY: 0, KWD: 3, USD: 2 });
  });

  it("audit_log is append-only for orbit_app", async () => {
    await expect(app.query("delete from audit_log")).rejects.toThrow(/permission denied/);
    await expect(app.query("update audit_log set action='x'")).rejects.toThrow(/permission denied/);
  });

  it("currencies is read-only for orbit_app", async () => {
    await expect(app.query("insert into currencies values ('ZZZ','x',2)")).rejects.toThrow(/permission denied/);
    await expect(app.query("update currencies set exponent=9")).rejects.toThrow(/permission denied/);
    await expect(app.query("delete from currencies")).rejects.toThrow(/permission denied/);
  });

  it("every tenant_id table has an index leading with tenant_id", async () => {
    const { rows } = await owner.query(`
      select c.table_name from information_schema.columns c
      where c.column_name = 'tenant_id' and c.table_schema = 'public'
        and not exists (
          select 1 from pg_index i
          where i.indrelid = ('public.' || quote_ident(c.table_name))::regclass
            and i.indkey[0] = (select attnum from pg_attribute a
              where a.attrelid = i.indrelid and a.attname = 'tenant_id'))`);
    expect(rows).toEqual([]);
  });

  it("keeps pgvector installed", async () => {
    const { rows } = await owner.query("select 1 from pg_extension where extname='vector'");
    expect(rows).toHaveLength(1);
  });
});
