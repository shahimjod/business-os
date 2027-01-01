import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, ForbiddenError, withTenant, type Grant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { listPipelines } from "@orbit/module-crm/service";
import { createOrganization } from "@orbit/module-org/service";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getMe } from "./account";
import { getActivity, getHomeDeals, getHomeOrg } from "./home";

// Users and sessions are written with the app role, as Better Auth does.
process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;

beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

const grant = (permission: string, scope: Grant["scope"] = "all"): Grant => ({ permission, scope });
const AUDIT = [grant("org.audit.values")];
const CRM = [grant("crm.deal.read"), grant("crm.deal.create"), grant("crm.pipeline.manage"), grant("crm.pipeline.read")];

async function newUser(): Promise<string> {
  const id = `home-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, "Home Owner", `${id}@x.com`]);
  return id;
}

async function orgCtx(grants: Grant[]): Promise<RequestContext> {
  const userId = await newUser();
  const { tenantId } = await createOrganization({ userId, name: `Org ${userId}` });
  return { userId, tenantId, grants, teamUserIds: [], via: "ui" };
}

/** Audit rows one second apart, oldest first: test.1, test.2, … */
const addAudit = (ctx: RequestContext, count: number) =>
  withTenant(ctx.tenantId, (tx) =>
    tx.execute(sql`insert into audit_log (id, tenant_id, created_at, actor_user_id, via, action, entity_type, entity_id)
      select gen_random_uuid(), ${ctx.tenantId}::uuid, now() + n * interval '1 second', ${ctx.userId}, 'ui', 'test.' || n, 'company', gen_random_uuid()
      from generate_series(1, ${count}::int) n`),
  );

/** An open deal of the caller in the first stage; raw, because a new organization has only its base currency enabled. */
async function addDeal(ctx: RequestContext, amount: bigint, currency: string): Promise<void> {
  const [p] = await listPipelines(ctx, {});
  await withTenant(ctx.tenantId, (tx) =>
    tx.execute(sql`insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, amount, currency, status)
      values (gen_random_uuid(), ${ctx.tenantId}, ${ctx.userId}, 'Deal', ${p!.id}, ${p!.stages[0]!.id}, ${amount.toString()}::bigint, ${currency}, 'open')`),
  );
}

it("reads the organization shown", async () => {
  const org = await getHomeOrg(await orgCtx([]));
  expect(org).toMatchObject({ status: "trial" });
  expect(org.baseCurrency).toMatch(/^[A-Z]{3}$/);
});

it("reads the signed-in person with the role in the organization shown", async () => {
  const ctx = await orgCtx([]);
  expect(await getMe(ctx)).toEqual({ name: "Home Owner", email: `${ctx.userId}@x.com`, role: "Owner" });
  // Somebody who is not in that organization has no role there.
  const other = await orgCtx([]);
  expect(await getMe({ ...other, tenantId: ctx.tenantId })).toMatchObject({ role: "" });
});

describe("getActivity", () => {
  it.each(["member", "viewer", "accountant"] as const)("shows the role %s only their own actions, on every page", async (role) => {
    const owner = await orgCtx(AUDIT);
    const me = { ...owner, userId: await newUser(), grants: defaultRoleGrants(role) };
    expect((await getActivity(me, { limit: 5 }))!.items).toEqual([]);
    await addAudit(me, 3);
    await addAudit(owner, 3);
    const first = (await getActivity(me, { limit: 2 }))!;
    expect(first.items.map((a) => a.action)).toEqual(["test.3", "test.2"]);
    const second = (await getActivity(me, { limit: 2, cursor: first.nextCursor! }))!;
    expect(second.items.map((a) => a.action)).toEqual(["test.1"]);
    expect(second.nextCursor).toBeNull();
    // A cursor of the Owner's feed gives no way into other people's rows.
    const theirs = (await getActivity(owner, { limit: 1 }))!.nextCursor!;
    expect((await getActivity(me, { limit: 5, cursor: theirs }))!.items).toHaveLength(3);
  });

  it("is null without the right to the history, and without a user", async () => {
    const ctx = await orgCtx([]);
    expect(await getActivity(ctx, { limit: 5 })).toBeNull();
    expect(await getActivity({ ...ctx, userId: null, grants: [grant("org.audit.read")] }, { limit: 5 })).toBeNull();
  });

  it("shows an Admin what other people did", async () => {
    const owner = await orgCtx(AUDIT);
    const admin = { ...owner, userId: await newUser(), grants: defaultRoleGrants("admin") };
    const feed = await getActivity(admin, { limit: 5 });
    expect(feed!.items.map((a) => a.action)).toEqual(["tenant.created"]);
  });

  it("pages newest first without gaps or repeats, and only through the own organization", async () => {
    const ctx = await orgCtx(AUDIT);
    const other = await orgCtx(AUDIT);
    await addAudit(ctx, 4);
    await addAudit(other, 3);
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = (await getActivity(ctx, { limit: 2, cursor }))!;
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((a) => a.action));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual(["test.4", "test.3", "test.2", "test.1", "tenant.created"]);
  });

  it("returns who, what and when only", async () => {
    const page = await getActivity(await orgCtx(AUDIT), { limit: 5 });
    expect(Object.keys(page!.items[0]!).sort()).toEqual(["action", "actorName", "createdAt", "id"]);
    expect(page!.nextCursor).toBeNull();
  });

  it("shows the first page for a cursor changed by hand, and no other organization for a foreign one", async () => {
    const ctx = await orgCtx(AUDIT);
    const other = await orgCtx(AUDIT);
    await addAudit(other, 3);
    expect((await getActivity(ctx, { limit: 5, cursor: "nonsense" }))!.items.map((a) => a.action)).toEqual(["tenant.created"]);
    // A date Postgres cannot read, although it looks like one.
    const longDate = Buffer.from(JSON.stringify([`2026-01-01T00:00:00.${"1".repeat(300)}Z`, randomUUID()])).toString("base64url");
    expect((await getActivity(ctx, { limit: 5, cursor: longDate }))!.items.map((a) => a.action)).toEqual(["tenant.created"]);
    const foreign = (await getActivity(other, { limit: 1 }))!.nextCursor!;
    expect((await getActivity(ctx, { limit: 5, cursor: foreign }))!.items.map((a) => a.action)).toEqual(["tenant.created"]);
  });
});

describe("getHomeDeals", () => {
  it("is refused without crm.deal.read", async () => {
    await expect(getHomeDeals(await orgCtx(AUDIT), "INR", [])).rejects.toThrow(ForbiddenError);
  });

  it("keeps currencies apart, base currency first, and names owners", async () => {
    const ctx = await orgCtx(CRM);
    await addDeal(ctx, 10000n, "USD");
    await addDeal(ctx, 500n, "INR");
    const { pipeline, deals } = await getHomeDeals(ctx, "INR", [{ id: ctx.userId!, name: "Ada" }]);
    expect(pipeline).toBeTruthy();
    expect(deals.currencies).toEqual(["INR", "USD"]);
    expect(deals.stages.reduce((n, s) => n + s.count, 0)).toBe(2);
    expect(deals.stages.flatMap((s) => s.totals)).toEqual(expect.arrayContaining([{ currency: "INR", amount: 500n }, { currency: "USD", amount: 10000n }]));
    expect(deals.owners).toEqual([{ id: ctx.userId, name: "Ada", count: 2 }]);
    expect(deals.months).toHaveLength(6);
  });

  it("counts only own deals for scope own, and never another organization's", async () => {
    const ctx = await orgCtx(CRM);
    await addDeal(await orgCtx(CRM), 1n, "EUR");
    await addDeal(ctx, 100n, "USD");
    const colleague: RequestContext = { ...ctx, userId: await newUser(), grants: [grant("crm.deal.read", "own")] };
    const { deals } = await getHomeDeals(colleague, "INR", []);
    expect(deals.stages.every((s) => s.count === 0)).toBe(true);
    expect(deals.owners).toEqual([]);
    expect(deals.currencies).toEqual(["INR"]);
    expect((await getHomeDeals(ctx, "INR", [])).deals.currencies).toEqual(["USD"]);
  });
});
