import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/migrate";
import { ownerDb } from "../src/client";
import { seedCurrencies } from "../src/seed";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190d000-0000-7000-8000-0000000000a5";
const B = "0190d000-0000-7000-8000-0000000000b5";
const U = "documents-db-user";
const TABLES = ["customer_billing_profiles", "payment_allocations", "payments", "sales_document_lines", "sales_document_taxes", "sales_documents"];
const ADDRESS = { street: "MG Road", city: "Bengaluru", country: "IN" };

type Client = pg.PoolClient | pg.Client;
type Row = Record<string, unknown>;
type Master = Record<"company" | "other" | "person" | "bank" | "sales" | "rate", string>;

let owner: pg.Pool;
let app: pg.Pool;
let worker: pg.Pool;
let a: Master;
let b: Master;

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
const asA = <T>(fn: (c: pg.PoolClient) => Promise<T>) => asTenant(app, A, fn);

async function insert(c: Client, table: string, row: Row): Promise<string> {
  const all: Row = { id: randomUUID(), tenant_id: A, ...row };
  const names = Object.keys(all);
  await c.query(`insert into ${table} (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(all));
  return all.id as string;
}

const addMaster = (tenant: string) =>
  asTenant(app, tenant, async (c): Promise<Master> => {
    const t = { tenant_id: tenant };
    return {
      company: await insert(c, "companies", { ...t, owner_id: U, name: "Customer" }),
      other: await insert(c, "companies", { ...t, owner_id: U, name: "Other" }),
      person: await insert(c, "people", { ...t, owner_id: U, first_name: "Person" }),
      bank: await insert(c, "ledger_accounts", { ...t, code: "1000", name: "Bank", type: "asset", is_payment_account: true }),
      sales: await insert(c, "ledger_accounts", { ...t, code: "4000", name: "Sales", type: "income" }),
      rate: await insert(c, "tax_rates", { ...t, name: "GST 18%", rate_bps: 1800, category: "standard" }),
    };
  });

const addDoc = (c: Client, o: Row = {}) => insert(c, "sales_documents", { type: "invoice", company_id: a.company, currency: "INR", net: 100, tax: 18, total: 118, ...o });
const addLine = (c: Client, document_id: string, o: Row = {}) =>
  insert(c, "sales_document_lines", { document_id, position: 1, description: "Work", quantity: "1", unit_price: 100, account_id: a.sales, net: 100, ...o });
const addTax = (c: Client, document_id: string, o: Row = {}) => insert(c, "sales_document_taxes", { document_id, category: "standard", rate_bps: 1800, taxable: 100, tax: 18, ...o });
const addPayment = (c: Client, o: Row = {}) =>
  insert(c, "payments", { kind: "payment", request_id: randomUUID(), payment_date: "2026-12-29", amount: 118, currency: "INR", account_id: a.bank, method: "bank_transfer", ...o });

let last = 0;
const newNumber = () => `T-${++last}`;
const issue = (c: Client, id: string, number = newNumber()) =>
  c.query(
    `update sales_documents set status = 'issued', number = $2, issue_date = '2026-12-29', issued_at = now(), seller = '{}', customer = '{}',
       balance_due = case when type in ('invoice', 'debit_note') then total end where id = $1`,
    [id, number],
  );
const SPLIT = { place_of_supply: "29", tax_split: true };

/** An issued document with one line and one tax row. */
const issued = (o: Row = {}, tenant = A) =>
  asTenant(app, tenant, async (c) => {
    const id = await addDoc(c, { tenant_id: tenant, ...o });
    const line = await addLine(c, id, { tenant_id: tenant, account_id: tenant === A ? a.sales : b.sales });
    const tax = await addTax(c, id, { tenant_id: tenant });
    await issue(c, id);
    return { id, line, tax };
  });
const note = (original: string, o: Row = {}): Row => ({ type: "credit_note", original_id: original, reason: "Too much charged", ...o });

/** Two open connections: `first` stays open while `second` runs into its lock. Returns what became of the second one. */
async function race(first: (c: pg.PoolClient) => Promise<unknown>, second: (c: pg.PoolClient) => Promise<unknown>): Promise<unknown> {
  const c = await app.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [A]);
    await first(c);
    const { rows } = await c.query("select pg_backend_pid() as pid");
    const done = asA(second).then(
      () => "done",
      (e: unknown) => e,
    );
    await expect
      .poll(async () => (await owner.query("select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [rows[0].pid])).rowCount, { timeout: 5_000 })
      .toBe(1);
    await c.query("commit");
    return await done;
  } finally {
    await c.query("rollback");
    c.release();
  }
}

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'documents-test-a'), ('${B}', 'B', 'documents-test-b')`);
  await owner.query(`insert into "user" (id, name, email) values ('${U}', 'u', 'documents-db@x.com')`);
  a = await addMaster(A);
  b = await addMaster(B);
});

afterAll(async () => {
  await owner.end();
  await app.end();
  await worker.end();
});

describe("issued means issued", () => {
  const change = (set: string) => (d: { id: string }) => `update sales_documents set ${set} where id = '${d.id}'`;
  const lines = "(id, tenant_id, document_id, position, description, quantity, unit_price, account_id, net)";
  const attacks: [string, (d: { id: string; line: string; tax: string; draft: string }) => string][] = [
    ["back to draft", change("status = 'draft', number = null, balance_due = null")],
    ["back to draft, everything else kept", change("status = 'draft'")],
    ["another total", change("net = 1, tax = 0, total = 1")],
    ["another number", change("number = 'X-1'")],
    ["another date", change("issue_date = '2026-01-01'")],
    ["another time of issue", change("issued_at = now() + interval '1 microsecond'")],
    ["another customer", change(`company_id = null, person_id = (select id from people limit 1)`)],
    ["another copy of the seller", change(`seller = '{"legal_name":"x"}'`)],
    ["other notes", change("notes = 'x'")],
    ["archived", change("archived_at = now()")],
    ["another type", change("type = 'debit_note', original_id = id, reason = 'x'")],
    ["a quote", change("type = 'quote', status = 'draft', number = null, balance_due = null")],
    ["another tenant", change(`tenant_id = '${B}'`)],
    ["another id", change("id = gen_random_uuid()")],
    ["the balance together with the rounding", change("balance_due = 0, rounding = 1")],
    ["a changed line", (d) => `update sales_document_lines set description = 'x' where id = '${d.line}'`],
    ["a line moved out", (d) => `update sales_document_lines set document_id = '${d.draft}' where id = '${d.line}'`],
    ["a line moved in", (d) => `update sales_document_lines set document_id = '${d.id}' where document_id = '${d.draft}'`],
    ["a line moved to another tenant", (d) => `update sales_document_lines set tenant_id = '${B}' where id = '${d.line}'`],
    ["a new line", (d) => `insert into sales_document_lines ${lines} values (gen_random_uuid(), '${A}', '${d.id}', 2, 'x', 1, 1, '${a.sales}', 1)`],
    ["a changed tax row", (d) => `update sales_document_taxes set tax = 0 where id = '${d.tax}'`],
    ["a tax row moved out", (d) => `update sales_document_taxes set document_id = '${d.draft}' where id = '${d.tax}'`],
    ["a tax row moved in", (d) => `update sales_document_taxes set document_id = '${d.id}', rate_bps = 1 where document_id = '${d.draft}'`],
    ["a new tax row", (d) => `insert into sales_document_taxes (id, tenant_id, document_id, rate_bps, taxable, tax) values (gen_random_uuid(), '${A}', '${d.id}', 0, 1, 0)`],
    [
      "a new line in the statement that issues",
      (d) => `with i as (update sales_documents set status = 'issued', number = 'CTE-1', issue_date = '2026-12-29', issued_at = now(), seller = '{}', customer = '{}', balance_due = total
                where id = '${d.draft}' returning id)
              insert into sales_document_lines ${lines} select gen_random_uuid(), '${A}', id, 2, 'x', 1, 1, '${a.sales}', 1 from i`,
    ],
  ];
  const target = async () => {
    const d = await issued();
    const draft = await asA(async (c) => {
      const id = await addDoc(c);
      await addLine(c, id);
      await addTax(c, id);
      return id;
    });
    return { ...d, draft };
  };

  it.each(attacks)("refuses %s, for the app and for the owner", async (_, attack) => {
    const d = await target();
    for (const pool of [app, owner]) await expect(asTenant(pool, A, (c) => c.query(attack(d)))).rejects.toThrow(/is issued|never change/);
  });

  it("refuses the app to delete lines and tax rows", async () => {
    const d = await target();
    for (const q of [`delete from sales_document_lines where id = '${d.line}'`, `delete from sales_document_taxes where id = '${d.tax}'`]) {
      await expect(asA((c) => c.query(q)), q).rejects.toThrow(/is issued/);
    }
  });

  // The column makes Postgres evaluate it per row, after the row was selected.
  const inB = (column: string) => `set_config('app.tenant_id', case when ${column} is null then '${A}' else '${B}' end, true) is not null`;
  const ready = "status = 'issued', issue_date = '2026-12-29', issued_at = now(), seller = '{}', customer = '{}'";

  it.each([
    ["line", "sales_document_lines", "description", () => `, account_id = '${b.sales}'`],
    ["tax", "sales_document_taxes", "taxable", () => ""],
  ] as const)("a %s of an issued document needs a visible parent", async (part, table, column, own) => {
    const d = await target();
    const draft = await asTenant(app, B, (c) => addDoc(c, { tenant_id: B, company_id: b.company }));
    const where = `where id = '${d[part]}' and ${inB(column)}`;
    for (const q of [`delete from ${table} ${where}`, `update ${table} set tenant_id = '${B}', document_id = '${draft}'${own()} ${where}`]) {
      await expect(asA((c) => c.query(q)), q).rejects.toThrow(/is issued or not visible/);
    }
    expect((await asA((c) => c.query(`select 1 from ${table} where id = $1 and document_id = $2`, [d[part], d.id]))).rowCount).toBe(1);
  });

  it("the rules of documents, new parts and payments do not depend on what is visible", async () => {
    const d = await target();
    const { split, original, payment } = await asA(async (c) => {
      const split = await addDoc(c, SPLIT);
      await addTax(c, split, { tax: 3 });
      const payment = await addPayment(c);
      await c.query("update payments set reversed_at = now() where id = $1", [payment]);
      return { split, original: await addDoc(c, note(d.id)), payment };
    });
    for (const [q, message] of [
      [`update sales_documents set notes = 'x' where id = '${d.id}' and ${inB("currency")}`, /is issued/],
      [`update sales_documents set ${ready}, number = 'V-1', balance_due = total where id = '${split}' and ${inB("currency")}`, /row-level security/],
      [`update sales_documents set ${ready}, number = 'V-2' where id = '${original}' and ${inB("currency")}`, /does not fit its original/],
      [`insert into sales_document_taxes (id, tenant_id, document_id, rate_bps, taxable, tax) select gen_random_uuid(), '${A}', id, 1, 1, 0 from sales_documents where id = '${d.id}' and ${inB("currency")}`, /row-level security/],
      [`update payments set reversed_at = null where id = '${payment}' and ${inB("currency")}`, /reversed once/],
    ] as const) {
      await expect(asA((c) => c.query(q)), q).rejects.toThrow(message);
    }
  });

  it.each(["credit_note", "debit_note"])("freezes a %s in the same way", async (type) => {
    const invoice = await issued();
    const d = await issued(note(invoice.id, { type }));
    for (const q of [change("notes = 'x'")(d), change("status = 'draft'")(d), `delete from sales_document_lines where id = '${d.line}'`, `delete from sales_document_taxes where id = '${d.tax}'`]) {
      await expect(asA((c) => c.query(q)), q).rejects.toThrow(/is issued/);
    }
  });

  it("still lets balance_due and updated_at change", async () => {
    const d = await issued();
    await asA(async (c) => {
      expect((await c.query("update sales_documents set balance_due = -5, updated_at = now() + interval '1 second' where id = $1", [d.id])).rowCount).toBe(1);
      expect((await c.query("select balance_due from sales_documents where id = $1", [d.id])).rows[0].balance_due).toBe("-5");
    });
  });

  it("refuses to insert a document that is already issued", async () => {
    const ready = { status: "issued", issue_date: "2026-12-29", issued_at: new Date(), seller: {}, customer: {}, balance_due: 118 };
    for (const pool of [app, owner]) {
      await expect(asTenant(pool, A, (c) => addDoc(c, { ...ready, number: newNumber() }))).rejects.toThrow(/inserted as a draft/);
    }
  });

  it("drafts change freely, with their lines and tax rows, but not in type, tenant or original", async () => {
    const [first, second] = [await issued(), await issued()];
    const draft = await asA(async (c) => {
      const id = await addDoc(c, note(first.id));
      const line = await addLine(c, id);
      await addTax(c, id);
      await c.query("update sales_documents set net = 50, tax = 9, total = 59, notes = 'x', archived_at = now() where id = $1", [id]);
      await c.query("update sales_documents set archived_at = null where id = $1", [id]);
      await c.query("update sales_document_lines set quantity = 2 where id = $1", [line]);
      expect((await c.query("delete from sales_document_lines where document_id = $1", [id])).rowCount).toBe(1);
      expect((await c.query("delete from sales_document_taxes where document_id = $1", [id])).rowCount).toBe(1);
      return id;
    });
    for (const set of ["type = 'debit_note'", "type = 'invoice', original_id = null", `original_id = '${second.id}'`, `tenant_id = '${B}'`]) {
      await expect(asA((c) => c.query(`update sales_documents set ${set} where id = $1`, [draft])), set).rejects.toThrow(/never change/);
    }
  });

  it("quotes are numbered but never frozen, and cannot be issued", async () => {
    const quote = await asA((c) => addDoc(c, { type: "quote" }));
    await expect(asA((c) => issue(c, quote))).rejects.toThrow(/sales_documents_status_chk/);
    await asA(async (c) => {
      const id = await addDoc(c, { type: "quote" });
      const line = await addLine(c, id);
      await c.query("update sales_documents set status = 'sent', number = $2 where id = $1", [id, newNumber()]);
      await c.query("update sales_document_lines set description = 'y' where id = $1", [line]);
      await c.query("update sales_documents set status = 'accepted', notes = 'y' where id = $1", [id]);
    });
  });

  it("a line cannot slip in while the document is being issued", async () => {
    const id = await asA((c) => addDoc(c));
    expect(await race((c) => issue(c, id), (c) => addLine(c, id))).toMatchObject({ message: expect.stringMatching(/is issued/) });
    expect((await asA((c) => c.query("select 1 from sales_document_lines where document_id = $1", [id]))).rowCount).toBe(0);
  });

  it("issuing waits for a line or tax row that is being added, and then checks it", async () => {
    const id = await asA((c) => addDoc(c, SPLIT));
    expect(await race((c) => addTax(c, id, { tax: 3 }), (c) => issue(c, id))).toMatchObject({ message: expect.stringMatching(/two equal halves/) });
  });
});

describe("checks at issue", () => {
  it.each<[string, Row, Row, boolean]>([
    ["an odd tax row", SPLIT, { tax: 17 }, false],
    ["odd document tax", { ...SPLIT, tax: 17, total: 117 }, {}, false],
    ["even tax", SPLIT, {}, true],
    ["an odd tax without split", { place_of_supply: "27", tax: 17, total: 117 }, { tax: 17 }, true],
  ])("tax_split with %s", async (_, doc, tax, ok) => {
    const run = asA(async (c) => {
      const id = await addDoc(c, doc);
      await addTax(c, id, tax);
      await issue(c, id);
    });
    await (ok ? run : expect(run).rejects.toThrow(/two equal halves/));
  });

  const issueNote = (original: string, o: Row) => asA(async (c) => issue(c, await addDoc(c, note(original, { ...SPLIT, ...o }))));

  it.each<[string, () => Row]>([
    ["supply type", () => ({ supply_type: "sez", tax_split: false })],
    ["place of supply", () => ({ place_of_supply: "27" })],
    ["missing place of supply", () => ({ place_of_supply: null, tax_split: false })],
    ["split", () => ({ tax_split: false })],
    ["currency", () => ({ currency: "USD" })],
    ["company", () => ({ company_id: a.other })],
    ["person", () => ({ company_id: null, person_id: a.person })],
  ])("refuses a note with another %s than its invoice", async (_, o) => {
    const { id } = await issued(SPLIT);
    for (const type of ["credit_note", "debit_note"]) await expect(issueNote(id, { type, ...o() }), type).rejects.toThrow(/does not fit its original/);
  });

  it("a credit note corrects an issued invoice or debit note, a debit note only an issued invoice", async () => {
    const invoice = (await issued(SPLIT)).id;
    const debit = (await issued(note(invoice, { type: "debit_note", ...SPLIT }))).id;
    const credit = (await issued(note(invoice, SPLIT))).id;
    await issueNote(debit, {});
    const [draft, quote] = await asA(async (c) => [await addDoc(c, SPLIT), await addDoc(c, { ...SPLIT, type: "quote" })] as const);
    for (const [original, type] of [[credit, "credit_note"], [draft, "credit_note"], [quote, "credit_note"], [credit, "debit_note"], [debit, "debit_note"], [draft, "debit_note"]] as const) {
      await expect(issueNote(original, { type })).rejects.toThrow(/does not fit its original/);
    }
    const own = randomUUID();
    await expect(asA(async (c) => issue(c, await addDoc(c, { id: own, ...note(own) })))).rejects.toThrow(/does not fit its original/);
    await expect(asA((c) => addDoc(c, note(randomUUID())))).rejects.toThrow(/sales_documents_tenant_original_fk/);
  });

  it("an issued document needs number, dates, seller, customer and balance", async () => {
    const id = await asA((c) => addDoc(c));
    const all = { number: "'N-1'", issue_date: "'2026-12-29'", issued_at: "now()", seller: "'{}'", customer: "'{}'", balance_due: "118" };
    for (const missing of Object.keys(all)) {
      const set = Object.entries(all).filter(([k]) => k !== missing).map(([k, v]) => `${k} = ${v}`);
      await expect(asA((c) => c.query(`update sales_documents set status = 'issued', ${set.join(", ")} where id = $1`, [id])), missing).rejects.toThrow(/sales_documents_(issued|balance)_chk/);
    }
  });
});

describe("rules of a row", () => {
  it.each<[string, Row]>([
    ["sales_documents_split_chk", { tax_split: true }],
    ["sales_documents_split_chk", { ...SPLIT, supply_type: "export" }],
    ["sales_documents_split_chk", { ...SPLIT, supply_type: "sez" }],
    ["sales_documents_supply_chk", { supply_type: "other" }],
    ["sales_documents_supply_chk", { place_of_supply: "2" }],
    ["sales_documents_supply_chk", { place_of_supply: "ka" }],
    ["sales_documents_type_chk", { type: "order" }],
    ["sales_documents_status_chk", { status: "sent" }],
    ["sales_documents_total_chk", { total: 119 }],
    ["sales_documents_total_chk", { net: -1, tax: 1, total: 0 }],
    ["sales_documents_original_chk", { type: "credit_note", reason: "x" }],
    ["sales_documents_original_chk", { original_id: randomUUID() }],
    ["sales_documents_original_chk", { type: "quote", original_id: randomUUID() }],
    ["sales_documents_reason_chk", { type: "credit_note", original_id: randomUUID() }],
    ["sales_documents_reason_chk", { type: "debit_note", original_id: randomUUID(), reason: " \n" }],
    ["sales_documents_balance_chk", { balance_due: 118 }],
    ["sales_documents_balance_chk", { type: "quote", balance_due: 118 }],
    ["sales_documents_draft_chk", { number: "N-2" }],
    ["sales_documents_draft_chk", { type: "quote", status: "sent", number: "Q-2", archived_at: new Date() }],
    ["sales_documents_number_chk", { type: "quote", status: "sent", number: "LONG-2026-1000000" }],
    ["sales_documents_number_chk", { type: "quote", status: "sent", number: "q-1" }],
    ["sales_documents_quote_chk", { type: "quote", quote_id: randomUUID() }],
    ["sales_documents_json_chk", { seller: "[]" }],
  ])("%s refuses %j", async (constraint, o) => {
    await expect(asA((c) => addDoc(c, o))).rejects.toThrow(constraint);
  });

  it("a document has one customer, only a draft may have none", async () => {
    await asA((c) => addDoc(c, { company_id: null }));
    await expect(asA((c) => addDoc(c, { person_id: a.person }))).rejects.toThrow(/sales_documents_customer_chk/);
    await expect(asA(async (c) => issue(c, await addDoc(c, { company_id: null })))).rejects.toThrow(/sales_documents_customer_chk/);
    await expect(asA((c) => addDoc(c, { type: "quote", status: "sent", company_id: null }))).rejects.toThrow(/sales_documents_customer_chk/);
  });

  it("supply_type is domestic and tax_split is off unless told otherwise; a rounding is allowed on every type", async () => {
    const { rows } = await asA(async (c) => c.query("select supply_type, tax_split, place_of_supply, status, balance_due from sales_documents where id = $1", [await addDoc(c, { rounding: 1 })]));
    expect(rows).toEqual([{ supply_type: "domestic", tax_split: false, place_of_supply: null, status: "draft", balance_due: null }]);
  });

  it("documents of different types cannot have the same number; another tenant can use it", async () => {
    const { id } = await issued();
    const number = (await asA((c) => c.query("select number from sales_documents where id = $1", [id]))).rows[0].number as string;
    const again: ((c: Client) => Promise<unknown>)[] = [
      async (c) => issue(c, await addDoc(c, note(id)), number),
      async (c) => issue(c, await addDoc(c, note(id, { type: "debit_note" })), number),
      (c) => addDoc(c, { type: "quote", status: "sent", number }),
    ];
    for (const fn of again) await expect(asA(fn)).rejects.toThrow(/sales_documents_tenant_number_uq/);
    await asTenant(app, B, (c) => addDoc(c, { tenant_id: B, company_id: b.company, type: "quote", status: "sent", number }));
  });

  it("a quote becomes one invoice", async () => {
    const quote = await asA((c) => addDoc(c, { type: "quote" }));
    await asA((c) => addDoc(c, { quote_id: quote }));
    await expect(asA((c) => addDoc(c, { quote_id: quote }))).rejects.toThrow(/sales_documents_tenant_quote_uq/);
  });

  it.each<[string, Row]>([
    ["sales_document_lines_amounts_chk", { quantity: "0" }],
    ["sales_document_lines_amounts_chk", { quantity: "NaN" }],
    ["sales_document_lines_amounts_chk", { unit_price: -1 }],
    ["sales_document_lines_unit_chk", { unit: "NINECHARS" }],
    ["sales_document_lines_item_code_chk", { item_code: "9" }],
    ["sales_document_lines_tax_category_chk", { tax_category: "other" }],
  ])("%s refuses the line %j", async (constraint, o) => {
    await expect(asA(async (c) => addLine(c, await addDoc(c), o))).rejects.toThrow(constraint);
  });

  it("a quantity cannot be infinite", async () => {
    await expect(asA(async (c) => addLine(c, await addDoc(c), { quantity: "Infinity" }))).rejects.toThrow(/numeric field overflow/);
  });

  it("one tax row per category, rate, code and flag, also when category and code are empty; none with reverse charge", async () => {
    const id = await asA((c) => addDoc(c));
    const empty = { category: null, rate_bps: 0, tax: 0 };
    await asA(async (c) => {
      await addTax(c, id, empty);
      await addTax(c, id, { ...empty, exemption_code: "LUT" });
      await addTax(c, id, { tax: 0, reverse_charge: true });
      await addTax(c, id);
    });
    await expect(asA((c) => addTax(c, id, empty))).rejects.toThrow(/sales_document_taxes_tenant_key_uq/);
    await expect(asA((c) => addTax(c, id, { rate_bps: 500, reverse_charge: true }))).rejects.toThrow(/sales_document_taxes_reverse_charge_chk/);
    await expect(asA((c) => addTax(c, id, { category: "other" }))).rejects.toThrow(/sales_document_taxes_category_chk/);
    await expect(asA((c) => addTax(c, id, { rate_bps: 500, tax: -1 }))).rejects.toThrow(/sales_document_taxes_amounts_chk/);
  });

  it("one billing profile per company and per person, for exactly one of them", async () => {
    const add = (o: Row) => asA((c) => insert(c, "customer_billing_profiles", o));
    for (const customer of [{ company_id: a.company }, { person_id: a.person }]) {
      await add(customer);
      await expect(add(customer)).rejects.toThrow(/customer_billing_profiles_tenant_(company|person)_uq/);
    }
    await expect(add({})).rejects.toThrow(/customer_billing_profiles_customer_chk/);
    await expect(add({ company_id: a.other, person_id: a.person })).rejects.toThrow(/customer_billing_profiles_customer_chk/);
    await expect(add({ company_id: a.other, payment_terms_days: 366 })).rejects.toThrow(/customer_billing_profiles_payment_terms_chk/);
    await expect(add({ company_id: a.other, address: "[]" })).rejects.toThrow(/customer_billing_profiles_address_chk/);
  });

  it("payments: a request is saved once and only a withholding row may have none", async () => {
    const request_id = randomUUID();
    await asA((c) => addPayment(c, { request_id }));
    await expect(asA((c) => addPayment(c, { request_id }))).rejects.toThrow(/payments_tenant_request_uq/);
    await expect(asA((c) => addPayment(c, { request_id: null }))).rejects.toThrow(/payments_request_chk/);
    await asA(async (c) => {
      for (let i = 0; i < 2; i++) await addPayment(c, { request_id: null, method: "withholding" });
    });
    await expect(asA((c) => addPayment(c, { amount: 0 }))).rejects.toThrow(/payments_amount_chk/);
    await expect(asA((c) => addPayment(c, { kind: "other" }))).rejects.toThrow(/payments_kind_chk/);
    await expect(asA((c) => addPayment(c, { method: "other2" }))).rejects.toThrow(/payments_method_chk/);
    const { id } = await issued();
    await expect(asA(async (c) => insert(c, "payment_allocations", { payment_id: await addPayment(c), document_id: id, amount: 0 }))).rejects.toThrow(/payment_allocations_amount_chk/);
  });

  it("a payment is reversed once, for the app and for the owner", async () => {
    const id = await asA((c) => addPayment(c));
    await asA((c) => c.query("update payments set reversed_at = now() where id = $1", [id]));
    for (const pool of [app, owner]) {
      for (const value of ["null", "now() + interval '1 day'"]) {
        await expect(asTenant(pool, A, (c) => c.query(`update payments set reversed_at = ${value} where id = $1`, [id]))).rejects.toThrow(/reversed once/);
      }
      await expect(asTenant(pool, A, (c) => addPayment(c, { reversed_at: new Date() }))).rejects.toThrow(/reversed once/);
    }
  });

  it("a customer with documents cannot be deleted", async () => {
    // A profile would refuse it too, so these customers have none.
    const [company, person] = await asA(async (c) => {
      const ids = [await insert(c, "companies", { owner_id: U, name: "C" }), await insert(c, "people", { owner_id: U, first_name: "P" })] as const;
      await addDoc(c, { company_id: ids[0] });
      await addDoc(c, { company_id: null, person_id: ids[1] });
      return ids;
    });
    for (const q of [`delete from companies where id = '${company}'`, `delete from people where id = '${person}'`]) {
      await expect(asTenant(owner, A, (c) => c.query(q)), q).rejects.toThrow(/sales_documents_tenant_(company|person)_fk/);
    }
  });
});

describe("rights and tenant isolation", () => {
  it("the catalog grants exactly the rights of the plan", async () => {
    const { rows } = await owner.query(
      `select table_name || ' ' || grantee || ' ' || privilege_type as g from information_schema.role_table_grants
       where table_name = any($1) and grantee <> 'orbit_owner' order by 1`,
      [TABLES],
    );
    const more: Record<string, string[]> = {
      customer_billing_profiles: ["UPDATE"],
      sales_documents: ["UPDATE"],
      sales_document_lines: ["DELETE", "UPDATE"],
      sales_document_taxes: ["DELETE", "UPDATE"],
    };
    expect(rows.map((r) => r.g).sort()).toEqual(
      TABLES.flatMap((t) => [...["INSERT", "SELECT", ...(more[t] ?? [])].map((p) => `${t} orbit_app ${p}`), `${t} orbit_worker SELECT`]).sort(),
    );
    const columns = await owner.query(
      `select table_name || '.' || column_name || ' ' || grantee as c from information_schema.role_column_grants
       where table_name in ('payments', 'payment_allocations') and grantee <> 'orbit_owner' and privilege_type = 'UPDATE'`,
    );
    expect(columns.rows).toEqual([{ c: "payments.reversed_at orbit_app" }]);
  });

  it("the app cannot change a payment or an allocation, delete documents or truncate; the worker only reads", async () => {
    for (const q of [
      "update payments set amount = 1",
      "update payments set reversed_at = now(), amount = 1",
      "update payment_allocations set amount = 1",
      ...TABLES.filter((t) => !/lines|taxes/.test(t)).map((t) => `delete from ${t}`),
      ...TABLES.map((t) => `truncate ${t} cascade`),
      "alter table sales_documents disable trigger all",
      "set session_replication_role = replica",
    ]) {
      await expect(asA((c) => c.query(q)), q).rejects.toThrow(/permission denied|must be owner/);
    }
    for (const t of TABLES) {
      await worker.query(`select 1 from ${t}`);
      for (const q of [`update ${t} set created_at = now()`, `delete from ${t}`, `insert into ${t} (id) values (gen_random_uuid())`]) {
        await expect(worker.query(q), q).rejects.toThrow(/permission denied/);
      }
    }
  });

  it("the app can change the new settings of the books", async () => {
    const { rowCount } = await asTenant(app, B, async (c) => {
      await insert(c, "finance_settings", {
        tenant_id: B, legal_name: "B", country: "DE", address: ADDRESS, base_currency: "EUR", fiscal_year_start_month: 1, payment_terms_days: 30,
        invoice_prefix: "INV", credit_note_prefix: "CN", quote_prefix: "QT", debit_note_prefix: "DN",
      });
      return c.query("update finance_settings set einvoice_required = not einvoice_required, phone = '1', email = 'b@x.com', debit_note_prefix = 'DBN' where not einvoice_required");
    });
    expect(rowCount).toBe(1);
    for (const prefix of ["INV", "CN", "QT", "dn"]) {
      await expect(asTenant(app, B, (c) => c.query("update finance_settings set debit_note_prefix = $1", [prefix])), prefix).rejects.toThrow(/finance_settings_prefix(es_differ)?_chk/);
    }
    await asTenant(app, B, (c) => insert(c, "number_series", { tenant_id: B, kind: "debit_note", fiscal_year: 2026, next_number: 1 }));
  });

  it("another tenant can neither read, change nor add rows", async () => {
    const d = await issued();
    await asA(async (c) => {
      await insert(c, "payment_allocations", { payment_id: await addPayment(c), document_id: d.id, amount: 118 });
      await insert(c, "customer_billing_profiles", { company_id: a.other });
    });
    for (const t of TABLES) {
      expect((await asA((c) => c.query(`select 1 from ${t}`))).rowCount, t).toBeGreaterThan(0);
      expect((await asTenant(app, B, (c) => c.query(`select 1 from ${t} where tenant_id <> $1`, [B]))).rowCount, t).toBe(0);
      expect((await app.query(`select 1 from ${t}`)).rowCount, `${t} without a tenant`).toBe(0);
    }
    expect((await asTenant(app, B, (c) => c.query("update sales_documents set notes = 'x' where id = $1", [d.id]))).rowCount).toBe(0);
    expect((await asTenant(app, B, (c) => c.query("delete from sales_document_lines where id = $1", [d.line]))).rowCount).toBe(0);
    for (const write of [
      (c: Client) => addDoc(c),
      (c: Client) => addLine(c, d.id),
      (c: Client) => addTax(c, d.id, { rate_bps: 1 }),
      (c: Client) => addPayment(c),
      (c: Client) => insert(c, "payment_allocations", { payment_id: randomUUID(), document_id: d.id, amount: 1 }),
      (c: Client) => insert(c, "customer_billing_profiles", { company_id: a.company }),
    ]) {
      await expect(asTenant(app, B, write)).rejects.toThrow(/row-level security/);
    }
  });

  it("no reference can point to another tenant", async () => {
    const theirs = await issued();
    const [quote, deal, payment] = await asA(async (c) => {
      const pipeline_id = await insert(c, "pipelines", { name: "P" });
      const stage_id = await insert(c, "pipeline_stages", { pipeline_id, name: "S", position: 0, probability_bps: 0, kind: "open" });
      return [await addDoc(c, { type: "quote" }), await insert(c, "deals", { owner_id: U, name: "D", pipeline_id, stage_id, currency: "INR" }), await addPayment(c)] as const;
    });
    const own = { tenant_id: B, company_id: b.company };
    const mine = await asTenant(app, B, (c) => addDoc(c, own));
    const line = { tenant_id: B, account_id: b.sales };
    const refused: [string, (c: Client) => Promise<unknown>][] = [
      ["sales_documents_tenant_company_fk", (c) => addDoc(c, { ...own, company_id: a.company })],
      ["sales_documents_tenant_person_fk", (c) => addDoc(c, { ...own, company_id: null, person_id: a.person })],
      ["sales_documents_tenant_original_fk", (c) => addDoc(c, { ...own, ...note(theirs.id) })],
      ["sales_documents_tenant_quote_fk", (c) => addDoc(c, { ...own, quote_id: quote })],
      ["sales_documents_tenant_deal_fk", (c) => addDoc(c, { ...own, deal_id: deal })],
      ["sales_document_lines_tenant_document_fk", (c) => addLine(c, theirs.id, line)],
      ["sales_document_lines_tenant_account_fk", (c) => addLine(c, mine, { ...line, account_id: a.sales })],
      ["sales_document_lines_tenant_original_fk", (c) => addLine(c, mine, { ...line, original_line_id: theirs.line })],
      ["sales_document_lines_tenant_tax_rate_fk", (c) => addLine(c, mine, { ...line, tax_rate_id: a.rate })],
      ["sales_document_taxes_tenant_document_fk", (c) => addTax(c, theirs.id, { tenant_id: B })],
      ["payments_tenant_account_fk", (c) => addPayment(c, { tenant_id: B })],
      ["payment_allocations_tenant_payment_fk", (c) => insert(c, "payment_allocations", { tenant_id: B, payment_id: payment, document_id: mine, amount: 1 })],
      ["payment_allocations_tenant_document_fk", async (c) => insert(c, "payment_allocations", { tenant_id: B, payment_id: await addPayment(c, { tenant_id: B, account_id: b.bank }), document_id: theirs.id, amount: 1 })],
      ["customer_billing_profiles_tenant_company_fk", (c) => insert(c, "customer_billing_profiles", { tenant_id: B, company_id: a.company })],
      ["customer_billing_profiles_tenant_person_fk", (c) => insert(c, "customer_billing_profiles", { tenant_id: B, person_id: a.person })],
    ];
    for (const [constraint, write] of refused) await expect(asTenant(app, B, write), constraint).rejects.toThrow(constraint);
  });
});

it("orbit_owner can delete a tenant with issued documents, notes and payments", async () => {
  const T = "0190d000-0000-7000-8000-0000000000c5";
  await owner.query(`insert into tenants (id, name, slug) values ('${T}', 'T', 'documents-test-t')`);
  const t = await addMaster(T);
  const own = { tenant_id: T, company_id: t.company };
  await asTenant(app, T, async (c) => {
    const quote = await addDoc(c, { ...own, type: "quote" });
    const id = await addDoc(c, { ...own, quote_id: quote });
    const original_line_id = await addLine(c, id, { tenant_id: T, account_id: t.sales, tax_rate_id: t.rate });
    await addTax(c, id, { tenant_id: T });
    await issue(c, id);
    const credit = await addDoc(c, { ...own, ...note(id) });
    await addLine(c, credit, { tenant_id: T, account_id: t.sales, original_line_id });
    await issue(c, credit);
    await issue(c, await addDoc(c, { tenant_id: T, company_id: null, person_id: t.person }));
    await insert(c, "payment_allocations", { tenant_id: T, payment_id: await addPayment(c, { tenant_id: T, account_id: t.bank }), document_id: id, amount: 118 });
    await insert(c, "customer_billing_profiles", own);
  });
  await owner.query("delete from tenants where id = $1", [T]);
  for (const table of TABLES) expect((await worker.query(`select 1 from ${table} where tenant_id = $1`, [T])).rowCount, table).toBe(0);
});

describe("upgrade of a database with books", () => {
  it("gives every tenant the first free debit note prefix", { timeout: 60_000 }, async () => {
    const name = "orbit_test_fin5up";
    const urlOf = (database: string, user?: string) => {
      const u = new URL(user ? (process.env.DATABASE_URL_TEST_SUPERUSER ?? process.env.DATABASE_URL_TEST_OWNER!) : process.env.DATABASE_URL_TEST_OWNER!);
      if (user && !process.env.DATABASE_URL_TEST_SUPERUSER) u.username = u.password = user; // as in global-setup.ts
      u.pathname = `/${database}`;
      return u.toString();
    };
    const run = async (url: string, fn: (c: pg.Client) => Promise<void>) => {
      const c = new pg.Client({ connectionString: url });
      await c.connect();
      try {
        await fn(c);
      } finally {
        await c.end();
      }
    };
    const drizzle = fileURLToPath(new URL("../drizzle", import.meta.url));
    const old = mkdtempSync(join(tmpdir(), "orbit-0024-"));
    const url = urlOf(name);
    await run(urlOf("postgres", "postgres"), async (admin) => {
      await admin.query("select pg_advisory_lock(hashtext($1))", [name]); // a second checkout on the same server waits
      const drop = () => admin.query(`drop database if exists ${name} with (force)`);
      try {
        await drop();
        await admin.query(`create database ${name} owner orbit_owner`);
        await run(urlOf(name, "postgres"), async (c) => void (await c.query("create extension vector")));
        cpSync(drizzle, old, { recursive: true });
        const journal = JSON.parse(readFileSync(join(drizzle, "meta", "_journal.json"), "utf8")) as { entries: { idx: number }[] };
        writeFileSync(join(old, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= 24) }));
        await migrate({ url, migrationsFolder: old });
        const db = ownerDb(url);
        await seedCurrencies(db);
        await db.$client.end();

        const books = [["INV", "CN", "QT"], ["DN", "CN", "DBN"], ["DEB", "DBN", "DN"]];
        await run(url, async (c) => {
          for (const [i, [invoice_prefix, credit_note_prefix, quote_prefix]] of books.entries()) {
            const tenant_id = randomUUID();
            await c.query("insert into tenants (id, name, slug) values ($1, 'T', $2)", [tenant_id, `t${i}`]);
            await c.query("select set_config('app.tenant_id', $1, false)", [tenant_id]);
            const row = { tenant_id, legal_name: `T${i}`, country: "DE", address: ADDRESS, base_currency: "EUR", fiscal_year_start_month: 1, payment_terms_days: 30 };
            await insert(c, "finance_settings", { ...row, invoice_prefix, credit_note_prefix, quote_prefix });
          }
        });
        await migrate({ url });
        await run(urlOf(name, "postgres"), async (c) => {
          const { rows } = await c.query("select debit_note_prefix as p, einvoice_required as e, phone, email from finance_settings order by legal_name");
          expect(rows).toEqual(["DN", "DEB", "DNT"].map((p) => ({ p, e: false, phone: null, email: null })));
          const column = await c.query("select is_nullable, column_default from information_schema.columns where table_name = 'finance_settings' and column_name = 'debit_note_prefix'");
          expect(column.rows).toEqual([{ is_nullable: "NO", column_default: null }]);
        });
      } finally {
        await drop();
        rmSync(old, { recursive: true });
      }
    });
  });
});
