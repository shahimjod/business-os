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
});
