import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq, sql } from "drizzle-orm";
import { appDb, auditLog, outboxEvents, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type AppTx, type RequestContext, type Scope } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization, updateOrganization } from "@orbit/module-org/service";
import { setupBooks } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

export type Env = { owner: pg.Pool; db: Db };

/** Owner pool + app DB registered as the kernel's connection. Pair with `stopEnv`. */
export async function startEnv(user: string): Promise<Env> {
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  const db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [user, `${user}@x.com`]);
  return { owner, db };
}

export async function stopEnv(env: Env): Promise<void> {
  setAppDb(undefined);
  await env.db.$client.end();
  await env.owner.end();
}

export const mk = (userId: string, tenantId: string, role: "owner" | "accountant" | "member" | "viewer"): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds: [],
  via: "ui",
});

export const withFinanceScope = (ctx: RequestContext, scope: Scope): RequestContext => ({ ...ctx, grants: [{ permission: "finance.*", scope }] });

const address = { street: "King Fahd Road", building_no: "1234", district: "Olaya", city: "Riyadh", postal_code: "12345", country: "SA" };
export const SAUDI = {
  legalName: "Test Co",
  legalNameAr: "شركة الاختبار",
  country: "SA",
  address,
  addressAr: { ...address, street: "طريق الملك فهد", district: "العليا", city: "الرياض" },
  taxNumber: "300000000000003",
  idType: "CRN",
  idNumber: "1010000001",
};
export const GERMAN = { legalName: "Test GmbH", country: "DE", address: { street: "Hauptstr. 1", city: "Berlin", country: "DE" } };

/** For an organization with INR and a financial year from April. */
export const INDIAN = {
  legalName: "Test Pvt Ltd",
  country: "IN",
  address: { street: "1 MG Road", city: "Bengaluru", postal_code: "560001", state: "29", country: "IN" },
  taxNumber: "29ABCDE1234F1ZW",
  einvoiceRequired: false,
};

/** A new organization without books. */
export async function newOrg(user: string, org: { baseCurrency?: string; fiscalYearStartMonth?: number } = {}): Promise<RequestContext> {
  const { tenantId } = await createOrganization({ userId: user, name: "Finance Co" });
  const ctx = mk(user, tenantId, "owner");
  await updateOrganization(ctx, { baseCurrency: "EUR", ...org });
  return ctx;
}

/** A new organization with German books in EUR. */
export async function newBooks(user: string, org: Parameters<typeof newOrg>[1] = {}): Promise<RequestContext> {
  const ctx = await newOrg(user, org);
  await setupBooks(ctx, GERMAN);
  return ctx;
}

export const audits = (ctx: RequestContext, action: string) =>
  withTenant(ctx.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, action)).orderBy(auditLog.id));
export const events = (ctx: RequestContext) => withTenant(ctx.tenantId, async (tx) => (await tx.select().from(outboxEvents)).map((e) => e.type));

/** Writes a document that has its number, directly by SQL: an issued one, or a sent quote. */
export async function addNumbered(tx: AppTx, ctx: RequestContext, type: "invoice" | "credit_note" | "debit_note" | "quote", number: string, originalId: string | null = null): Promise<string> {
  const [id, company] = [crypto.randomUUID(), crypto.randomUUID()];
  await tx.execute(sql`insert into companies (id, tenant_id, owner_id, name) values (${company}, ${ctx.tenantId}, ${ctx.userId}, 'Customer')`);
  await tx.execute(sql`
    insert into sales_documents (id, tenant_id, type, company_id, original_id, reason, currency, net, total)
    select ${id}, ${ctx.tenantId}, ${type}, coalesce((select company_id from sales_documents where id = ${originalId}), ${company}), ${originalId}, ${originalId && "Test"}, base_currency, 100, 100 from finance_settings`);
  await tx.execute(
    type === "quote"
      ? sql`update sales_documents set status = 'sent', number = ${number} where id = ${id}`
      : sql`update sales_documents set status = 'issued', number = ${number}, issue_date = '2026-05-01', issued_at = now(), seller = '{}', customer = '{}',
              balance_due = case when type <> 'credit_note' then total end where id = ${id}`,
  );
  return id;
}
export const numbered = (ctx: RequestContext, ...args: [type: Parameters<typeof addNumbered>[2], number: string, originalId?: string]) =>
  withTenant(ctx.tenantId, (tx) => addNumbered(tx, ctx, ...args));

/** Runs `fn` in a transaction that stays open until `finish("commit" | "rollback")`. `result` is there while it is open. */
export async function openTx<T>(ctx: RequestContext, fn: (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) => Promise<T>) {
  let end!: (how: "commit" | "rollback") => void;
  const ended = new Promise<"commit" | "rollback">((r) => (end = r));
  let done!: Promise<unknown>;
  const result = await new Promise<T>((resolve, reject) => {
    done = withTenant(ctx.tenantId, async (tx) => {
      resolve(await fn(tx));
      if ((await ended) === "rollback") throw new Error("rolled back by the test");
    }).catch((e: Error) => {
      reject(e);
      if (e.message !== "rolled back by the test") throw e;
    });
  });
  return { result, finish: (how: "commit" | "rollback") => (end(how), done) };
}

/** Waits until `sessions` sessions of this database wait for a lock. */
export async function untilBlocked(env: Env, sessions = 1): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const { rows } = await env.owner.query(
      "select distinct l.pid from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and a.datname = current_database()",
    );
    if (rows.length >= sessions) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("nothing waits for a lock");
}
