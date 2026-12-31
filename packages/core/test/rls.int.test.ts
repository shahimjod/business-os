import { fileURLToPath } from "node:url";
import pg from "pg";
import { sql } from "drizzle-orm";
import { appDb } from "@orbit/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "../src";
import { setAppDb } from "../src/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190a000-0000-7000-8000-00000000000a";
const B = "0190a000-0000-7000-8000-00000000000b";
const U = "rls-user";
const R = "0190a000-0000-7000-8000-0000000000c1";
const M = "0190a000-0000-7000-8000-0000000000c2";
const T = "0190a000-0000-7000-8000-0000000000c3";
const E = "0190a000-0000-7000-8000-0000000000c4";
const P = "0190a000-0000-7000-8000-0000000000c5";
const S = "0190a000-0000-7000-8000-0000000000c6";
const L = ["0190a000-0000-7000-8000-0000000000c7", "0190a000-0000-7000-8000-0000000000c8"];
const J = "0190a000-0000-7000-8000-0000000000c9";
const D = "0190a000-0000-7000-8000-0000000000d1";
const PAY = "0190a000-0000-7000-8000-0000000000d2";
const C = "0190a000-0000-7000-8000-0000000000d3";

// Minimal valid row per tenant table, FK parents (R, M, T, U, P, S, L, J, C, D, PAY) come first in insertion order.
const factories: Record<string, (t: string) => string> = {
  roles: (t) => `insert into roles (id, tenant_id, name, key) values ('${R}', '${t}', 'r', 'custom')`,
  memberships: (t) => `insert into memberships (id, tenant_id, user_id) values ('${M}', '${t}', '${U}')`,
  teams: (t) => `insert into teams (id, tenant_id, name) values ('${T}', '${t}', 't')`,
  role_permissions: (t) => `insert into role_permissions (id, tenant_id, role_id, permission, scope) values (gen_random_uuid(), '${t}', '${R}', 'x.y.z', 'all')`,
  membership_roles: (t) => `insert into membership_roles (id, tenant_id, membership_id, role_id) values (gen_random_uuid(), '${t}', '${M}', '${R}')`,
  team_members: (t) => `insert into team_members (id, tenant_id, team_id, user_id) values (gen_random_uuid(), '${t}', '${T}', '${U}')`,
  invitations: (t) => `insert into invitations (id, tenant_id, email, role_id, token_hash, invited_by, expires_at) values (gen_random_uuid(), '${t}', 'i@x.com', '${R}', 'h-${t}', '${U}', now())`,
  audit_log: (t) => `insert into audit_log (id, tenant_id, via, action, entity_type, entity_id) values (gen_random_uuid(), '${t}', 'system', 'a', 'e', '${E}')`,
  outbox_events: (t) => `insert into outbox_events (id, tenant_id, type, payload) values (gen_random_uuid(), '${t}', 'x', '{}')`,
  activities: (t) =>
    `insert into activities (id, tenant_id, subject_type, subject_id, kind, body, owner_id) values (gen_random_uuid(), '${t}', 'company', '${E}', 'note', '{"text":"n"}', '${U}')`,
  field_definitions: (t) => `insert into field_definitions (id, tenant_id, object_type, key, label, type) values (gen_random_uuid(), '${t}', 'o', 'k', 'l', 'text')`,
  tenant_currencies: (t) => `insert into tenant_currencies (id, tenant_id, code) values (gen_random_uuid(), '${t}', 'USD')`,
  tax_rates: (t) => `insert into tax_rates (id, tenant_id, name, rate_bps) values (gen_random_uuid(), '${t}', 'vat', 1000)`,
  companies: (t) => `insert into companies (id, tenant_id, owner_id, name) values ('${C}', '${t}', '${U}', 'c')`,
  people: (t) => `insert into people (id, tenant_id, owner_id, first_name) values (gen_random_uuid(), '${t}', '${U}', 'p')`,
  saved_views: (t) => `insert into saved_views (id, tenant_id, owner_id, module, name, query) values (gen_random_uuid(), '${t}', '${U}', 'directory.company', 'v', '{}')`,
  usage_counters: (t) => `insert into usage_counters (tenant_id, user_id, action, window_start, used) values ('${t}', '${U}', 'a', now(), 1)`,
  record_merges: (t) =>
    `insert into record_merges (id, tenant_id, kind, kept_id, merged_id, merged_by, moved, filled) values (gen_random_uuid(), '${t}', 'company', '${E}', '${P}', '${U}', '{}', '{}')`,
  pipelines: (t) => `insert into pipelines (id, tenant_id, name) values ('${P}', '${t}', 'p')`,
  pipeline_stages: (t) =>
    `insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values ('${S}', '${t}', '${P}', 's', 0, 0, 'open')`,
  deals: (t) =>
    `insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency) values (gen_random_uuid(), '${t}', '${U}', 'd', '${P}', '${S}', 'USD')`,
  finance_settings: (t) =>
    `insert into finance_settings (id, tenant_id, legal_name, country, address, base_currency, fiscal_year_start_month, payment_terms_days, invoice_prefix, credit_note_prefix, quote_prefix, debit_note_prefix)
     values (gen_random_uuid(), '${t}', 'f', 'US', '{}', 'USD', 1, 30, 'INV', 'CN', 'QT', 'DN')`,
  number_series: (t) => `insert into number_series (id, tenant_id, kind, fiscal_year, next_number) values (gen_random_uuid(), '${t}', 'invoice', 2026, 1)`,
  // Two accounts and two lines: the database refuses an entry with fewer than two lines or with two lines on one account.
  ledger_accounts: (t) => `insert into ledger_accounts (id, tenant_id, code, name, type) values ('${L[0]}', '${t}', '1', 'a', 'asset'), ('${L[1]}', '${t}', '2', 'b', 'asset')`,
  journal_entries: (t) =>
    `insert into journal_entries (id, tenant_id, entry_no, entry_date, currency, source_type, source_id, created_by, line_count, total)
     values ('${J}', '${t}', '1', now(), 'USD', 's', '${E}', '${U}', 2, 1)`,
  journal_lines: (t) =>
    `insert into journal_lines (id, tenant_id, entry_id, account_id, position, amount, currency, currency_amount)
     values (gen_random_uuid(), '${t}', '${J}', '${L[0]}', 1, 1, 'USD', 1), (gen_random_uuid(), '${t}', '${J}', '${L[1]}', 2, -1, 'USD', -1)`,
  customer_billing_profiles: (t) => `insert into customer_billing_profiles (id, tenant_id, company_id) values (gen_random_uuid(), '${t}', '${C}')`,
  sales_documents: (t) => `insert into sales_documents (id, tenant_id, type, currency) values ('${D}', '${t}', 'invoice', 'USD')`,
  sales_document_lines: (t) =>
    `insert into sales_document_lines (id, tenant_id, document_id, position, description, quantity, unit_price, account_id, net)
     values (gen_random_uuid(), '${t}', '${D}', 1, 'l', 1, 1, '${L[0]}', 1)`,
  sales_document_taxes: (t) => `insert into sales_document_taxes (id, tenant_id, document_id, rate_bps, taxable, tax) values (gen_random_uuid(), '${t}', '${D}', 0, 1, 0)`,
  payments: (t) =>
    `insert into payments (id, tenant_id, kind, request_id, payment_date, amount, currency, account_id, method)
     values ('${PAY}', '${t}', 'payment', '${E}', now(), 1, 'USD', '${L[0]}', 'cash')`,
  payment_allocations: (t) => `insert into payment_allocations (id, tenant_id, payment_id, document_id, amount) values (gen_random_uuid(), '${t}', '${PAY}', '${D}', 1)`,
};

const ROWS: Record<string, number> = { ledger_accounts: 2, journal_lines: 2 };

let owner: pg.Pool;
let tenantTables: string[] = [];
const appUrl = () => process.env.DATABASE_URL_TEST_APP!;

const count = (tx: Parameters<Parameters<typeof withTenant>[1]>[0], table: string) =>
  tx.execute(sql.raw(`select count(*)::int as n from ${table}`)).then((r) => (r.rows[0] as { n: number }).n);

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  const { rows } = await owner.query(
    "select table_name from information_schema.columns where column_name='tenant_id' and table_schema='public' order by 1",
  );
  tenantTables = rows.map((r) => r.table_name);
  const missing = tenantTables.filter((t) => !factories[t]);
  if (missing.length) throw new Error(`No fixture factory for tenant tables: ${missing.join(", ")}`);

  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'rls-a'), ('${B}', 'B', 'rls-b') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'rls@x.com') on conflict do nothing`);
  // FORCE RLS applies to the owner too: insert each row with the tenant context set, in a transaction.
  const parents = ["roles", "memberships", "teams", "pipelines", "pipeline_stages", "ledger_accounts", "journal_entries", "companies", "sales_documents", "payments"];
  const order = [...parents, ...tenantTables.filter((t) => !parents.includes(t))];
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [A]);
    for (const t of order) await c.query(factories[t]!(A));
    await c.query("commit");
  } finally {
    c.release();
  }
  setAppDb(appDb(appUrl()));
});

afterAll(async () => {
  await owner.end();
});

describe("RLS tenant isolation", () => {
  it("discovers tenant tables", () => expect(tenantTables.length).toBeGreaterThanOrEqual(13));

  it("every tenant table has RLS forced", async () => {
    const { rows } = await owner.query("select relname from pg_class where relrowsecurity and relforcerowsecurity");
    expect(rows.map((r) => r.relname)).toEqual(expect.arrayContaining(tenantTables));
  });

  it("only allow-listed RLS-bypassing objects exist (SECURITY DEFINER functions, extra policies)", async () => {
    const definers = await owner.query(
      "select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef order by 1",
    );
    expect(definers.rows.map((r) => r.proname)).toEqual(["invitation_by_token_hash", "search_company_ids", "search_deal_ids", "search_people_ids", "user_memberships"]);
    for (const r of definers.rows) expect(r.proconfig, r.proname).toContainEqual(expect.stringMatching(/^search_path=/));
    const policies = await owner.query(
      "select tablename, policyname, cmd, roles::text[] as roles from pg_policies where schemaname = 'public' and policyname <> 'tenant_isolation' order by 1",
    );
    const ownerRead = (policyname: string) => (tablename: string) => ({ tablename, policyname, cmd: "SELECT", roles: ["orbit_owner"] });
    expect(policies.rows).toEqual(
      [
        ...["invitations", "membership_roles", "memberships", "roles"].map(ownerRead("identity_lookup")),
        ...["companies", "deals", "people"].map(ownerRead("record_search")),
      ].sort((a, b) => (a.tablename < b.tablename ? -1 : 1)),
    );
  });

  it("tenant B cannot read tenant A rows; tenant A can", async () => {
    for (const t of tenantTables) {
      expect(await withTenant(B, (tx) => count(tx, t)), `${t} as B`).toBe(0);
      expect(await withTenant(A, (tx) => count(tx, t)), `${t} as A`).toBe(ROWS[t] ?? 1);
    }
  });

  it("cannot insert row for another tenant", async () => {
    for (const t of tenantTables) {
      await expect(
        withTenant(B, (tx) => tx.execute(sql.raw(factories[t]!(A)))),
        t,
      ).rejects.toMatchObject({ cause: { message: expect.stringContaining("new row violates row-level security policy") } });
    }
  });

  it("reused pooled connection outside withTenant sees no rows", async () => {
    const db = appDb(appUrl(), { max: 1 });
    setAppDb(db);
    try {
      expect(await withTenant(A, (tx) => count(tx, "memberships"))).toBe(1);
      const r = await db.execute(sql`select count(*)::int as n from memberships`);
      expect((r.rows[0] as { n: number }).n).toBe(0);
    } finally {
      setAppDb(undefined);
      await db.$client.end();
    }
  });
});
