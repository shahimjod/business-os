import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190d000-0000-7000-8000-0000000000a7";
const B = "0190d000-0000-7000-8000-0000000000b7";
const U = "ledger-db-user";
const TABLES = ["finance_settings", "journal_entries", "journal_lines", "ledger_accounts", "number_series"];
const ADDRESS = JSON.stringify({ street: "King Fahd Road", city: "Riyadh", country: "SA" });

let owner: pg.Pool;
let app: pg.Pool;
let worker: pg.Pool;
let old: string; // a posted entry of tenant A
let a: string[]; // four accounts of tenant A
let b: string[];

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

type Line = [account: string, amount: number];
type Entry = { tenant?: string; source?: string; reverses?: string; lineCount?: number; total?: number };

async function addLines(c: pg.PoolClient, entry: string, lines: Line[], o: { tenant?: string; from?: number } = {}): Promise<void> {
  for (const [i, [account, amount]] of lines.entries()) {
    await c.query(
      "insert into journal_lines (id, tenant_id, entry_id, account_id, position, amount, currency, currency_amount) values (gen_random_uuid(), $1, $2, $3, $4, $5, 'SAR', $5)",
      [o.tenant ?? A, entry, account, (o.from ?? 1) + i, amount],
    );
  }
}

/** Inserts an entry with its lines. The header says two lines and 100 unless told otherwise. */
async function post(c: pg.PoolClient, lines: Line[], o: Entry = {}): Promise<string> {
  const { rows } = await c.query(
    `insert into journal_entries (id, tenant_id, entry_no, entry_date, currency, source_type, source_id, reverses_entry_id, created_by, line_count, total)
     values (gen_random_uuid(), $1, left(gen_random_uuid()::text, 13), '2026-12-27', 'SAR', 'test', coalesce($2::uuid, gen_random_uuid()), $3, $4, $5, $6) returning id`,
    [o.tenant ?? A, o.source ?? null, o.reverses ?? null, U, o.lineCount ?? 2, o.total ?? 100],
  );
  await addLines(c, rows[0].id, lines, { tenant: o.tenant });
  return rows[0].id;
}

const addAccounts = (tenant: string) =>
  asTenant(app, tenant, async (c) => {
    const { rows } = await c.query(
      `insert into ledger_accounts (id, tenant_id, code, name, type, system_key, is_payment_account)
       values (gen_random_uuid(), $1, '1000', 'Bank', 'asset', 'bank', true), (gen_random_uuid(), $1, '1100', 'Receivable', 'asset', 'receivable', false),
              (gen_random_uuid(), $1, '4000', 'Sales', 'income', null, false), (gen_random_uuid(), $1, '6000', 'Expenses', 'expense', null, false) returning id`,
      [tenant],
    );
    return rows.map((r) => r.id as string);
  });

const addBooks = (c: pg.PoolClient, tenant: string, o: { invoice?: string; address?: string } = {}) =>
  c.query(
    `insert into finance_settings (id, tenant_id, legal_name, country, address, base_currency, fiscal_year_start_month, payment_terms_days, invoice_prefix, credit_note_prefix, quote_prefix, debit_note_prefix)
     values (gen_random_uuid(), $1, 'Test Co', 'SA', $2, 'SAR', 1, 30, $3, 'CN', 'QT', 'DN')`,
    [tenant, o.address ?? ADDRESS, o.invoice ?? "INV"],
  );

const addSeries = (c: pg.PoolClient, tenant: string, kind = "invoice") =>
  c.query("insert into number_series (id, tenant_id, kind, fiscal_year, next_number) values (gen_random_uuid(), $1, $2, 2026, 1)", [tenant, kind]);

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'ledger-test-a'), ('${B}', 'B', 'ledger-test-b') on conflict do nothing`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'ledger-db@x.com') on conflict do nothing`);
  a = await addAccounts(A);
  b = await addAccounts(B);
  await asTenant(app, A, async (c) => {
    await addBooks(c, A);
    await addSeries(c, A);
  });
  old = await asTenant(app, A, (c) => post(c, [[a[0]!, 100], [a[2]!, -100]]));
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("journal balance, checked at commit", () => {
  it("accepts a balanced entry", async () => {
    const id = await asTenant(app, A, (c) => post(c, [[a[0]!, 100], [a[1]!, 15], [a[2]!, -115]], { lineCount: 3, total: 115 }));
    expect((await asTenant(app, A, (c) => c.query("select 1 from journal_lines where entry_id = $1", [id]))).rowCount).toBe(3);
  });

  it.each<[string, Entry, () => Line[]]>([
    ["+100 and -99", {}, () => [[a[0]!, 100], [a[2]!, -99]]],
    ["no lines", {}, () => []],
    ["fewer lines than line_count", { lineCount: 3 }, () => [[a[0]!, 100], [a[2]!, -100]]],
    ["another total than its lines", { total: 99 }, () => [[a[0]!, 100], [a[2]!, -100]]],
  ])("refuses an entry with %s", async (_, o, lines) => {
    const c = await app.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.tenant_id', $1, true)", [A]);
      await post(c, lines(), o); // accepted until the commit
      await expect(c.query("commit")).rejects.toThrow(/journal entry .* does not balance/);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("refuses lines added to an old entry, also when they balance", async () => {
    await expect(asTenant(app, A, (c) => addLines(c, old, [[a[1]!, 5], [a[3]!, -5]], { from: 3 }))).rejects.toThrow(/does not balance/);
  });

  it.each([["another tenant", B], ["no tenant", ""]])("still checks when the transaction ends with %s set", async (_, last) => {
    const bad = (lines: Line[]) =>
      asTenant(app, A, async (c) => {
        await post(c, lines);
        await c.query("select set_config('app.tenant_id', $1, true)", [last]);
      });
    await expect(bad([[a[0]!, 100], [a[2]!, -99]])).rejects.toThrow(/does not balance/);
    await expect(bad([])).rejects.toThrow(/does not balance/);
    await bad([[a[0]!, 100], [a[2]!, -100]]); // and a correct one is not refused by mistake
  });

  it("leaves the tenant setting as it was when the check runs before the commit", async () => {
    await asTenant(app, A, async (c) => {
      await post(c, [[a[0]!, 100], [a[2]!, -100]]);
      await c.query("select set_config('app.tenant_id', $1, true)", [B]);
      await c.query("set constraints all immediate");
      expect((await c.query("select current_setting('app.tenant_id') as t")).rows[0].t).toBe(B);
    });
  });

  it("binds the owner too, for changed and deleted lines", async () => {
    await expect(asTenant(owner, A, (c) => c.query("update journal_lines set amount = 99 where entry_id = $1 and amount = 100", [old]))).rejects.toThrow(/does not balance/);
    await expect(asTenant(owner, A, (c) => c.query("delete from journal_lines where entry_id = $1", [old]))).rejects.toThrow(/does not balance/);
    await expect(asTenant(owner, A, (c) => c.query("update journal_entries set total = 1 where id = $1", [old]))).rejects.toThrow(/does not balance/);
  });
});

describe("journal rules", () => {
  it("posts a source once and reverses an entry once", async () => {
    const source = "0190d000-0000-7000-8000-0000000000e7";
    const good = (): Line[] => [[a[0]!, 100], [a[2]!, -100]];
    await asTenant(app, A, (c) => post(c, good(), { source }));
    await expect(asTenant(app, A, (c) => post(c, good(), { source }))).rejects.toThrow(/journal_entries_tenant_source_uq/);
    const swapped = (): Line[] => [[a[0]!, -100], [a[2]!, 100]];
    await asTenant(app, A, (c) => post(c, swapped(), { reverses: old }));
    await expect(asTenant(app, A, (c) => post(c, swapped(), { reverses: old }))).rejects.toThrow(/journal_entries_tenant_reverses_uq/);
  });

  it("refuses a line of 0 and a second line for the same account", async () => {
    await expect(asTenant(app, A, (c) => post(c, [[a[0]!, 0]]))).rejects.toThrow(/journal_lines_amount_chk/);
    await expect(asTenant(app, A, (c) => post(c, [[a[0]!, 50], [a[0]!, 50], [a[2]!, -100]], { lineCount: 3 }))).rejects.toThrow(/journal_lines_tenant_entry_account_uq/);
  });
});

describe("rights", () => {
  it("the app cannot change the journal or the fixed columns", async () => {
    for (const q of [
      "update journal_entries set memo = 'x'",
      "update journal_lines set amount = 1",
      "update finance_settings set base_currency = 'USD'",
      "update finance_settings set fiscal_year_start_month = 4",
      "update ledger_accounts set type = 'income'",
      "update ledger_accounts set system_key = 'x'",
      "update ledger_accounts set is_payment_account = false",
      "update number_series set kind = 'quote'",
      "update number_series set fiscal_year = 2027",
    ]) {
      await expect(asTenant(app, A, (c) => c.query(q)), q).rejects.toThrow(/permission denied/);
    }
  });

  it("the app can change the rest, and the tax rate columns", async () => {
    await asTenant(app, A, async (c) => {
      for (const q of [
        `update finance_settings set legal_name = 'New Co', legal_name_ar = 'شركة', country = 'SA', address = address, address_ar = address, tax_number = '300000000000003',
           id_type = 'CRN', id_number = '1010010000', lock_date = '2026-01-31', payment_terms_days = 14, invoice_prefix = 'A', credit_note_prefix = 'B', quote_prefix = 'C', updated_at = now()`,
        "update ledger_accounts set code = '6001', name = 'Costs', name_ar = 'x', archived_at = now(), updated_at = now() where code = '6000'",
        "update number_series set next_number = next_number + 1, updated_at = now()",
      ]) {
        expect((await c.query(q)).rowCount, q).toBe(1);
      }
      await c.query("insert into tax_rates (id, tenant_id, name, rate_bps, category, exemption_code) values (gen_random_uuid(), $1, 'Export', 0, 'zero', 'VATEX-SA-32')", [A]);
      await c.query("insert into tax_rates (id, tenant_id, name, rate_bps) values (gen_random_uuid(), $1, 'Plain', 0)", [A]);
    });
  });

  it("the app cannot delete or truncate; the worker only reads", async () => {
    for (const t of TABLES) {
      for (const q of [`delete from ${t}`, `truncate ${t} cascade`]) {
        await expect(asTenant(app, A, (c) => c.query(q)), q).rejects.toThrow(/permission denied/);
        await expect(worker.query(q), q).rejects.toThrow(/permission denied/);
      }
      expect((await worker.query(`select 1 from ${t}`)).rowCount, t).toBeGreaterThan(0);
      for (const q of [`update ${t} set created_at = now()`, `insert into ${t} (id) values (gen_random_uuid())`]) {
        await expect(worker.query(q), q).rejects.toThrow(/permission denied/);
      }
    }
  });

  it("the catalog grants exactly the rights of the plan", async () => {
    const { rows } = await owner.query(
      `select table_name || ' ' || grantee || ' ' || privilege_type as g from information_schema.role_table_grants
       where table_name = any($1) and grantee <> 'orbit_owner' order by 1`,
      [TABLES],
    );
    expect(rows.map((r) => r.g)).toEqual(TABLES.flatMap((t) => [`${t} orbit_app INSERT`, `${t} orbit_app SELECT`, `${t} orbit_worker SELECT`]));
    const columns = await owner.query(
      `select table_name as t, array_agg(column_name::text order by column_name) as c from information_schema.role_column_grants
       where table_name = any($1) and grantee in ('orbit_app', 'orbit_worker', 'PUBLIC') and privilege_type = 'UPDATE' group by 1 order by 1`,
      [TABLES],
    );
    expect(columns.rows).toEqual([
      {
        t: "finance_settings",
        c: [
          "address", "address_ar", "country", "credit_note_prefix", "debit_note_prefix", "einvoice_required", "email", "id_number", "id_type",
          "invoice_prefix", "legal_name", "legal_name_ar", "lock_date", "payment_terms_days", "phone", "quote_prefix", "tax_number", "updated_at",
        ],
      },
      { t: "ledger_accounts", c: ["archived_at", "code", "name", "name_ar", "updated_at"] },
      { t: "number_series", c: ["next_number", "updated_at"] },
    ]);
  });
});

describe("tenant isolation", () => {
  it("another tenant can neither read, change nor add rows", async () => {
    const mine = { finance_settings: 0, journal_entries: 0, journal_lines: 0, ledger_accounts: 4, number_series: 0 };
    for (const [t, n] of Object.entries(mine)) {
      expect((await asTenant(app, B, (c) => c.query(`select 1 from ${t}`))).rowCount, t).toBe(n);
      expect((await app.query(`select 1 from ${t}`)).rowCount, `${t} without a tenant`).toBe(0);
    }
    for (const q of ["update finance_settings set legal_name = 'x'", "update number_series set next_number = 9", "update ledger_accounts set name = 'x' where code = '4000' and tenant_id <> $1"]) {
      expect((await asTenant(app, B, (c) => c.query(q, q.includes("$1") ? [B] : []))).rowCount, q).toBe(0);
    }
    for (const write of [
      (c: pg.PoolClient) => addBooks(c, A),
      (c: pg.PoolClient) => addSeries(c, A, "quote"),
      (c: pg.PoolClient) => post(c, []),
      (c: pg.PoolClient) => addLines(c, old, [[a[1]!, 5]]),
      (c: pg.PoolClient) => c.query("insert into ledger_accounts (id, tenant_id, code, name, type) values (gen_random_uuid(), $1, '9', 'x', 'asset')", [A]),
    ]) {
      await expect(asTenant(app, B, write)).rejects.toThrow(/row-level security/);
    }
  });

  it("a line or a reversal cannot point to another tenant", async () => {
    await expect(asTenant(app, B, (c) => addLines(c, old, [[b[0]!, 5]], { tenant: B }))).rejects.toThrow(/journal_lines_tenant_entry_fk/);
    await expect(asTenant(app, B, (c) => post(c, [[a[0]!, 100], [b[2]!, -100]], { tenant: B }))).rejects.toThrow(/journal_lines_tenant_account_fk/);
    await expect(asTenant(app, B, (c) => post(c, [[b[0]!, 100], [b[2]!, -100]], { tenant: B, reverses: old }))).rejects.toThrow(/journal_entries_tenant_reverses_fk/);
  });
});

describe("checks", () => {
  it("one row of settings per tenant, with three different prefixes of 1 to 4 letters", async () => {
    await expect(asTenant(app, A, (c) => addBooks(c, A))).rejects.toThrow(/finance_settings_tenant_uq/);
    for (const invoice of ["", "INVOI", "IN1", "inv"]) {
      await expect(asTenant(app, B, (c) => addBooks(c, B, { invoice })), invoice).rejects.toThrow(/finance_settings_prefix_chk/);
    }
    await expect(asTenant(app, B, (c) => addBooks(c, B, { invoice: "CN" }))).rejects.toThrow(/finance_settings_prefixes_differ_chk/);
    await expect(asTenant(app, B, (c) => addBooks(c, B, { address: "[]" }))).rejects.toThrow(/finance_settings_address_chk/);
  });

  it("accounts: unique code and system key, known type, and only an asset is a payment account", async () => {
    const add = (code: string, type: string, key: string | null, payment = false) =>
      asTenant(app, A, (c) =>
        c.query("insert into ledger_accounts (id, tenant_id, code, name, type, system_key, is_payment_account) values (gen_random_uuid(), $1, $2, 'x', $3, $4, $5)", [A, code, type, key, payment]),
      );
    await expect(add("1000", "asset", null)).rejects.toThrow(/ledger_accounts_tenant_code_uq/);
    await expect(add("1001", "asset", "bank")).rejects.toThrow(/ledger_accounts_tenant_system_key_uq/);
    await expect(add("1001", "other", null)).rejects.toThrow(/ledger_accounts_type_chk/);
    await expect(add("1001", "liability", null, true)).rejects.toThrow(/ledger_accounts_payment_chk/);
  });

  it.each([
    ["journal_entries_line_count_chk", 0, 0],
    ["journal_entries_total_chk", 2, 0],
  ])("%s refuses an entry without lines that says %i lines and a total of %i", async (constraint, lineCount, total) => {
    // Without these checks an empty entry with 0 lines and a total of 0 would count as balanced.
    await expect(asTenant(app, A, (c) => post(c, [], { lineCount, total }))).rejects.toThrow(constraint);
  });

  const account = (code: string, name: string) =>
    `insert into ledger_accounts (id, tenant_id, code, name, type) values (gen_random_uuid(), '${A}', ${code}, ${name}, 'asset')`;
  const series = (kind: string, year: number, next: number) =>
    `insert into number_series (id, tenant_id, kind, fiscal_year, next_number) values (gen_random_uuid(), '${A}', '${kind}', ${year}, ${next})`;
  const books = (country: string, month: number, terms: number) =>
    `insert into finance_settings (id, tenant_id, legal_name, country, address, base_currency, fiscal_year_start_month, payment_terms_days, invoice_prefix, credit_note_prefix, quote_prefix, debit_note_prefix)
     values (gen_random_uuid(), '${A}', 'x', '${country}', '{}', 'SAR', ${month}, ${terms}, 'INV', 'CN', 'QT', 'DN')`;
  it.each([
    ["finance_settings_country_chk", books("sa", 1, 30)],
    ["finance_settings_fiscal_month_chk", books("SA", 13, 30)],
    ["finance_settings_payment_terms_chk", books("SA", 1, 366)],
    [
      "journal_entries_memo_chk",
      `insert into journal_entries (id, tenant_id, entry_no, entry_date, currency, source_type, source_id, memo, created_by, line_count, total)
       values (gen_random_uuid(), '${A}', 'memo', '2026-12-27', 'SAR', 'test', gen_random_uuid(), repeat('x', 501), '${U}', 2, 100)`,
    ],
    ["ledger_accounts_code_chk", account("repeat('1', 21)", "'x'")],
    ["ledger_accounts_name_chk", account("'9001'", "''")],
    ["number_series_kind_chk", series("other", 2030, 1)],
    ["number_series_year_chk", series("quote", 999, 1)],
    ["number_series_next_chk", series("quote", 2030, 0)],
  ])("%s refuses a bad value", async (constraint, insert) => {
    await expect(asTenant(app, A, (c) => c.query(insert))).rejects.toThrow(constraint);
  });

  it("one number series per kind and year; only known tax categories", async () => {
    await expect(asTenant(app, A, (c) => addSeries(c, A))).rejects.toThrow(/number_series_tenant_kind_year_uq/);
    await expect(
      asTenant(app, A, (c) => c.query("insert into tax_rates (id, tenant_id, name, rate_bps, category) values (gen_random_uuid(), $1, 'Bad', 0, 'other')", [A])),
    ).rejects.toThrow(/tax_rates_category_chk/);
  });
});

describe("deleting a whole tenant", () => {
  it("stays possible for the owner, with books and entries", async () => {
    const T = "0190d000-0000-7000-8000-0000000000c7";
    await owner.query(`insert into tenants (id, name, slug) values ('${T}', 'T', 'ledger-test-t')`);
    const t = await addAccounts(T);
    await asTenant(app, T, async (c) => {
      await addBooks(c, T);
      const first = await post(c, [[t[0]!, 100], [t[2]!, -100]], { tenant: T });
      await post(c, [[t[0]!, -100], [t[2]!, 100]], { tenant: T, reverses: first });
    });
    await owner.query("delete from tenants where id = $1", [T]);
    for (const table of TABLES) expect((await worker.query(`select 1 from ${table} where tenant_id = $1`, [T])).rowCount, table).toBe(0);
  });
});
