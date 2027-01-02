import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { appDb, auditLog, type Db } from "@orbit/db";
import { withTenant, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { archiveDeal, createDeal, DEAL_EXPORT_LIMITS } from "@orbit/module-crm/service";
import { IMPORT_LIMITS } from "@orbit/module-directory/csv";
import { createCompany, createPerson } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { exportDeals } from "./deals-export";

// The session is the only thing faked; everything below the request context is real.
const state = vi.hoisted(() => ({ ctx: undefined as unknown, auditFails: false }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../../../../../lib/auth", () => ({ auth: { api: { getSession: async () => null } } }));
vi.mock("../../../../../lib/request-context", async (original) => {
  const actual = await original<typeof import("../../../../../lib/request-context")>();
  return { getRequestContext: async () => state.ctx ?? actual.getRequestContext() };
});
vi.mock("@orbit/module-crm/service", async (original) => {
  const actual = await original<typeof import("@orbit/module-crm/service")>();
  return {
    ...actual,
    recordDealExport: async (...args: Parameters<typeof actual.recordDealExport>) => {
      if (state.auditFails) throw new Error("audit write failed");
      return actual.recordDealExport(...args);
    },
  };
});

process.loadEnvFile(fileURLToPath(new URL("../../../../../../../../.env", import.meta.url)));
let db: Db;
beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});
afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});
beforeEach(() => {
  state.ctx = undefined;
  state.auditFails = false;
});

const ALL: Grant[] = ["crm.deal.read", "crm.deal.create", "crm.deal.archive", "directory.company.read", "directory.company.create", "directory.person.read", "directory.person.create", "org.member.read"]
  .map((permission) => ({ permission, scope: "all" as const }));

async function newUser(name: string): Promise<string> {
  const id = `dexp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, name, `${id}@x.com`]);
  return id;
}
async function tenant(): Promise<RequestContext> {
  const userId = await newUser("Export Owner");
  const { tenantId } = await createOrganization({ userId, name: `Org ${userId}` });
  return { userId, tenantId, grants: ALL, teamUserIds: [], via: "ui" };
}
const get = (query = "", init?: RequestInit, org = (state.ctx as RequestContext | undefined)?.tenantId ?? "") =>
  exportDeals(new Request(`http://app.test/crm/deals/export?${query}&org=${org}`, init));
const lines = async (res: Response) => (await res.text()).split("\r\n").filter(Boolean);
const names = async (query: string) => (await lines(await get(query))).slice(1).map((l) => l.split(",")[0]);
const audits = async (ctx: RequestContext) =>
  (await withTenant(ctx.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, "deal.exported")))).map((a) => a.after as { count: number });

it("has the limits of the other exports: they share one counter", () => {
  expect(IMPORT_LIMITS).toMatchObject(DEAL_EXPORT_LIMITS);
});

it("exports the deals with readable amounts, guarded cells and one audit entry", async () => {
  const ctx = await tenant();
  const company = await createCompany(ctx, { name: "Acme" });
  const person = await createPerson(ctx, { firstName: "Ann", lastName: "Lee" });
  await createDeal(ctx, { name: "=HYPERLINK(1)", amount: 125050n, companyId: company.id, personId: person.id, expectedCloseDate: "2027-03-01" });
  state.ctx = ctx;
  const res = await get();
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  expect(res.headers.get("content-disposition")).toMatch(/filename="deals-\d{4}-\d{2}-\d{2}\.csv"$/);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const [header, row] = await lines(res);
  expect(header).toContain("Name,Amount,Currency,Stage,Status,Company,Person,Owner,Expected close date,Created");
  expect(row).toMatch(/^"?'=HYPERLINK\(1\)"?,1250\.50,USD,Lead,Open,Acme,Ann Lee,Export Owner,2027-03-01,\d{4}-/);
  expect(await audits(ctx)).toMatchObject([{ count: 1 }]);
});

it("follows the list's filters; hostile values never widen or fail", async () => {
  const ctx = await tenant();
  const company = await createCompany(ctx, { name: "Acme" });
  await createDeal(ctx, { name: "Alpha", companyId: company.id });
  await createDeal(ctx, { name: "Beta" });
  await archiveDeal(ctx, { id: (await createDeal(ctx, { name: "Old" })).id });
  state.ctx = ctx;
  expect(await names("sort=name&dir=asc")).toEqual(["Alpha", "Beta"]);
  expect(await names("q=alp")).toEqual(["Alpha"]);
  expect(await names(`company=${company.id}`)).toEqual(["Alpha"]);
  expect(await names("archived=true")).toContain("Old");
  expect(await names("sort=drop%20table&owner=everyone&limit=9999&cursor=zzz&__proto__=x")).toHaveLength(2);
  expect((await get("q=a%00b")).status).toBe(400);
});

it("keeps to the caller's organization, record scope and readable links", async () => {
  const ctx = await tenant();
  const other = await tenant();
  const mate = { ...ctx, userId: await newUser("Mate") };
  const company = await createCompany(ctx, { name: "Secret Co" });
  await createDeal(ctx, { name: "Mine", companyId: company.id });
  await createDeal(other, { name: "Foreign" });
  state.ctx = ctx;
  expect(await names("")).toEqual(["Mine"]);
  // Own scope of another member: nothing of the owner's.
  state.ctx = { ...mate, grants: [{ permission: "crm.deal.read", scope: "own" }, { permission: "org.member.read", scope: "all" }] };
  expect(await names("owner=team")).toEqual([]);
  // Reads deals, not companies: the name stays out of the file.
  state.ctx = { ...ctx, grants: ctx.grants.filter((g) => !g.permission.startsWith("directory.")) };
  const text = await (await get()).text();
  expect(text).toContain("Mine");
  expect(text).not.toContain("Secret Co");
});

it("refuses without permission, session, the shown organization, or from another site, and audits none of them", async () => {
  const ctx = await tenant();
  await createDeal(ctx, { name: "Mine" });
  state.ctx = { ...ctx, grants: ctx.grants.filter((g) => g.permission !== "crm.deal.read") };
  expect((await get()).status).toBe(403);
  state.ctx = ctx;
  expect((await get("", { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
  const switched = await get("", undefined, (await tenant()).tenantId);
  expect(switched.status).toBe(403);
  expect(switched.headers.get("x-orbit-org-switched")).toBe("1");
  const head = await get("", { method: "HEAD" });
  expect(await head.text()).toBe("");
  state.ctx = undefined;
  expect((await get()).status).toBe(401);
  expect(await audits(ctx)).toEqual([]);
});

it("stops at 10,000 rows and says so only when there are more", async () => {
  const ctx = await tenant();
  const first = await createDeal(ctx, { name: "D 0" });
  const insert = (from: number, to: number) =>
    withTenant(ctx.tenantId, (tx) =>
      tx.execute(sql`insert into deals (id, tenant_id, owner_id, name, amount, currency, pipeline_id, stage_id, status)
        select gen_random_uuid(), ${ctx.tenantId}, ${ctx.userId}, 'D ' || g, 100, 'USD', ${first.pipelineId}, ${first.stageId}, 'open' from generate_series(${from}::int, ${to}::int) g`),
    );
  state.ctx = ctx;
  await insert(1, 9_999);
  const full = await get();
  expect(full.headers.get("x-orbit-export-truncated")).toBeNull();
  expect(new Set((await lines(full)).slice(1)).size).toBe(10_000);
  await insert(10_000, 10_000);
  const capped = await get();
  expect(capped.headers.get("x-orbit-export-truncated")).toBe("1");
  expect((await lines(capped)).slice(1)).toHaveLength(10_000);
  expect((await audits(ctx)).map((a) => a.count)).toEqual([10_000, 10_000]);
}, 60_000);

it("answers 429 with Retry-After when the hour's exports of all lists are used up, and audits nothing", async () => {
  const ctx = await tenant();
  await withTenant(ctx.tenantId, (tx) =>
    tx.execute(sql`insert into usage_counters (tenant_id, user_id, action, window_start, used)
      values (${ctx.tenantId}, ${ctx.userId}, 'directory.export', now() - interval '45 minutes', ${IMPORT_LIMITS.exportsPerHour})`),
  );
  state.ctx = ctx;
  const res = await get();
  expect(res.status).toBe(429);
  expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(await res.text()).toBe("");
  expect(await audits(ctx)).toEqual([]);
});

it("sends no file when the audit entry cannot be written", async () => {
  state.ctx = await tenant();
  state.auditFails = true;
  await expect(get()).rejects.toThrow("audit write failed");
});
