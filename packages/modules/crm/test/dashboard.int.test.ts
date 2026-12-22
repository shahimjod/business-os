import { sql, type SQL } from "drizzle-orm";
import { ForbiddenError, NotFoundError, withTenant, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPipeline, getCrmDashboard, listPipelines, monthKeys, type PipelineView } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
const OWNER = "crm-d-owner";
const M1 = "crm-d-m1";
const M2 = "crm-d-m2";
const OTHER = "crm-d-other";
const USERS = [OWNER, M1, M2, OTHER];
let n = 0;

type DealRow = { owner: string; stage: string; amount?: bigint; currency?: string; archived?: boolean; status?: "open" | "won" | "lost"; closedAt?: SQL };

const now = sql`now()`;
const ago = (interval: string) => sql`now() - ${interval}::interval`;

/** Raw deals as orbit_app. Returns the new ids in order. status + closed_at must agree (deals_closed_consistent). */
async function insertDeals(ctx: RequestContext, pipelineId: string, rows: DealRow[]): Promise<string[]> {
  return withTenant(ctx.tenantId, async (tx) => {
    const ids: string[] = [];
    for (const r of rows) {
      const res = await tx.execute<{ id: string }>(sql`insert into deals
        (id, tenant_id, owner_id, name, pipeline_id, stage_id, amount, currency, archived_at, status, closed_at)
        values (gen_random_uuid(), ${ctx.tenantId}, ${r.owner}, ${`Deal ${++n}`}, ${pipelineId}, ${r.stage}, ${(r.amount ?? 0n).toString()}::bigint,
          ${r.currency ?? "USD"}, ${r.archived ? sql`now()` : null}, ${r.status ?? "open"}, ${r.closedAt ?? null}) returning id`);
      ids.push(res.rows[0]!.id);
    }
    return ids;
  });
}

/** `times` audit rows for one entity, created `interval` ago (e.g. "3 weeks"). */
async function audit(ctx: RequestContext, entityType: string, entityId: string, interval = "0 seconds", times = 1): Promise<void> {
  await asTenant(env.owner, ctx.tenantId, async (c) => {
    for (let i = 0; i < times; i++) {
      await c.query(
        `insert into audit_log (id, tenant_id, via, action, entity_type, entity_id, created_at)
         values (gen_random_uuid(), $1, 'system', 'updated', $2, $3, now() - $4::interval)`,
        [ctx.tenantId, entityType, entityId, interval],
      );
    }
  });
}

async function freshTenant(name: string, members: string[] = []): Promise<RequestContext> {
  const { tenantId } = await createOrganization({ userId: OWNER, name });
  for (const m of members) await addMember(env.owner, tenantId, m);
  return mk(OWNER, tenantId, "owner");
}

const pipelineOf = async (ctx: RequestContext): Promise<PipelineView> => (await listPipelines(ctx, {}))[0]!;
const stage = (p: PipelineView, name: string) => p.stages.find((s) => s.name === name)!.id;
const utcMonth = () => new Date().toISOString().slice(0, 7);

beforeAll(async () => {
  env = await startEnv(USERS);
});

afterAll(async () => {
  await stopEnv(env);
});

describe("getCrmDashboard", () => {
  it("byStage lists every active stage in order with per-currency totals", async () => {
    const ctx = await freshTenant("CRM D Stages");
    const p = await pipelineOf(ctx);
    await insertDeals(ctx, p.id, [
      { owner: OWNER, stage: stage(p, "Lead"), amount: 100n, currency: "USD" },
      { owner: OWNER, stage: stage(p, "Lead"), amount: 250n, currency: "USD" },
      { owner: OWNER, stage: stage(p, "Lead"), amount: 40n, currency: "EUR" },
    ]);
    const d = await getCrmDashboard(ctx, {});
    expect(d.pipeline).toEqual({ id: p.id, name: "Sales" });
    expect(d.byStage).toHaveLength(6);
    expect(d.byStage.map((s) => s.name)).toEqual(["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]);
    expect(d.byStage[0]).toMatchObject({ count: 3, totals: [{ currency: "EUR", amount: 40n }, { currency: "USD", amount: 350n }] });
    expect(d.byStage[1]).toMatchObject({ count: 0, totals: [] });
  });

  it("big amounts sum exactly", async () => {
    const ctx = await freshTenant("CRM D Big");
    const p = await pipelineOf(ctx);
    await insertDeals(ctx, p.id, [1, 2, 3].map(() => ({ owner: OWNER, stage: stage(p, "Lead"), amount: 999999999999999n })));
    const d = await getCrmDashboard(ctx, {});
    expect(d.byStage[0]!.totals).toEqual([{ currency: "USD", amount: 2999999999999997n }]);
  });

  it("archived deals are excluded from byStage, wonLost and byOwner", async () => {
    const ctx = await freshTenant("CRM D Archived");
    const p = await pipelineOf(ctx);
    await insertDeals(ctx, p.id, [
      { owner: OWNER, stage: stage(p, "Lead"), amount: 5n, archived: true },
      { owner: OWNER, stage: stage(p, "Won"), amount: 9n, archived: true, status: "won", closedAt: now },
    ]);
    const d = await getCrmDashboard(ctx, {});
    expect(d.byStage.every((s) => s.count === 0 && s.totals.length === 0)).toBe(true);
    expect(d.wonLost.every((m) => m.won === 0 && m.lost === 0)).toBe(true);
    expect(d.byOwner).toEqual([]);
  });

  it("wonLost has 6 months oldest first with zeros", async () => {
    const ctx = await freshTenant("CRM D WonLost");
    const p = await pipelineOf(ctx);
    await insertDeals(ctx, p.id, [
      { owner: OWNER, stage: stage(p, "Won"), amount: 70n, status: "won", closedAt: now },
      { owner: OWNER, stage: stage(p, "Lost"), amount: 30n, status: "lost", closedAt: ago("2 months") },
      { owner: OWNER, stage: stage(p, "Won"), amount: 11n, status: "won", closedAt: ago("7 months") },
    ]);
    const d = await getCrmDashboard(ctx, {});
    expect(d.wonLost).toHaveLength(6);
    expect(d.wonLost.map((m) => m.month)).toEqual(monthKeys(utcMonth(), 6));
    expect(d.wonLost[5]).toMatchObject({ won: 1, lost: 0, wonTotals: [{ currency: "USD", amount: 70n }] });
    expect(d.wonLost[3]).toMatchObject({ won: 0, lost: 1, wonTotals: [] });
    expect([0, 1, 2, 4].every((i) => d.wonLost[i]!.won === 0 && d.wonLost[i]!.lost === 0 && d.wonLost[i]!.wonTotals.length === 0)).toBe(true);
  });

  it("wonLost buckets in the tenant time zone", async () => {
    const ctx = await freshTenant("CRM D Zone");
    await asTenant(env.owner, ctx.tenantId, (c) => c.query("update tenants set time_zone = 'Pacific/Auckland' where id = $1", [ctx.tenantId]));
    const p = await pipelineOf(ctx);
    // 2 hours before the current UTC month starts: still last month in UTC, but already this month in Auckland.
    const edge = sql`(date_trunc('month', now() at time zone 'UTC') at time zone 'UTC') - interval '2 hours'`;
    await insertDeals(ctx, p.id, [{ owner: OWNER, stage: stage(p, "Won"), amount: 1n, status: "won", closedAt: edge }]);
    const d = await getCrmDashboard(ctx, {});
    expect(d.wonLost[5]!.won).toBe(1);
    expect(d.wonLost[4]!.won).toBe(0);
  });

  it("byOwner counts open deals per owner, sorted by count", async () => {
    const ctx = await freshTenant("CRM D Owners", [M1, M2]);
    const p = await pipelineOf(ctx);
    await insertDeals(ctx, p.id, [
      { owner: M1, stage: stage(p, "Lead"), amount: 10n },
      { owner: M1, stage: stage(p, "Qualified"), amount: 10n },
      { owner: M2, stage: stage(p, "Lead"), amount: 5n },
      { owner: M2, stage: stage(p, "Won"), amount: 99n, status: "won", closedAt: now },
    ]);
    const d = await getCrmDashboard(ctx, {});
    expect(d.byOwner).toEqual([
      { ownerId: M1, count: 2, totals: [{ currency: "USD", amount: 20n }] },
      { ownerId: M2, count: 1, totals: [{ currency: "USD", amount: 5n }] },
    ]);
  });

  it("member own scope sees only own deals in all four widgets", async () => {
    const ctx = await freshTenant("CRM D Scope", [M1, M2]);
    const m1Own: RequestContext = {
      ...mk(M1, ctx.tenantId, "member", [M2]), // shares a team with m2: still must not widen the own read scope
      grants: [{ permission: "crm.deal.read", scope: "own" }],
    };
    const p = await pipelineOf(ctx);
    const [m1Lead, , m1Won] = await insertDeals(ctx, p.id, [
      { owner: M1, stage: stage(p, "Lead"), amount: 10n },
      { owner: M1, stage: stage(p, "Lead"), amount: 20n },
      { owner: M1, stage: stage(p, "Won"), amount: 30n, status: "won", closedAt: now },
    ]);
    const [m2Lead] = await insertDeals(ctx, p.id, [
      { owner: M2, stage: stage(p, "Lead"), amount: 1000n },
      { owner: M2, stage: stage(p, "Lead"), amount: 2000n },
      { owner: M2, stage: stage(p, "Won"), amount: 3000n, status: "won", closedAt: now },
    ]);
    await audit(ctx, "deal", m1Lead!, "0 seconds", 2);
    await audit(ctx, "deal", m1Won!, "0 seconds", 1);
    await audit(ctx, "deal", m2Lead!, "0 seconds", 4); // another member's deal: must not count
    const d = await getCrmDashboard(m1Own, {});
    expect(d.byStage[0]).toMatchObject({ count: 2, totals: [{ currency: "USD", amount: 30n }] });
    expect(d.wonLost[5]).toMatchObject({ won: 1, wonTotals: [{ currency: "USD", amount: 30n }] });
    expect(d.byOwner).toEqual([{ ownerId: M1, count: 2, totals: [{ currency: "USD", amount: 30n }] }]);
    expect(d.activity.total).toBe(3);
  });

  it("activity counts deal audit rows per week, excludes other pipelines and other entity types", async () => {
    const ctx = await freshTenant("CRM D Activity");
    const p = await pipelineOf(ctx);
    const q = await createPipeline(ctx, { name: "Second pipeline" });
    const [d1] = await insertDeals(ctx, p.id, [{ owner: OWNER, stage: stage(p, "Lead") }]);
    const [d2] = await insertDeals(ctx, q.id, [{ owner: OWNER, stage: q.stages[0]!.id }]);
    await audit(ctx, "deal", d1!, "0 seconds", 2);
    await audit(ctx, "deal", d1!, "3 weeks", 1);
    await audit(ctx, "company", d1!, "0 seconds", 5);
    await audit(ctx, "deal", d2!, "0 seconds", 1);
    const d = await getCrmDashboard(ctx, {});
    expect(d.activity.total).toBe(3);
    expect(d.activity.weeks).toHaveLength(8);
    expect(d.activity.weeks[7]!.count).toBe(2);
    expect(d.activity.weeks[4]!.count).toBe(1);
  });

  it("needs crm.deal.read; a viewer can read", async () => {
    const ctx = await freshTenant("CRM D Perm");
    await expect(getCrmDashboard({ ...ctx, grants: [] }, {})).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getCrmDashboard(mk(M1, ctx.tenantId, "viewer"), {})).resolves.toMatchObject({ pipeline: { name: "Sales" } });
  });

  it("other-tenant pipelineId raises NotFound", async () => {
    const ctx = await freshTenant("CRM D Mine");
    const { tenantId } = await createOrganization({ userId: OTHER, name: "CRM D Foreign" });
    const foreign = (await listPipelines(mk(OTHER, tenantId, "owner"), {}))[0]!;
    await expect(getCrmDashboard(ctx, { pipelineId: foreign.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("fresh tenant: default pipeline, 6 zero stages, 6 zero months, empty byOwner, total 0", async () => {
    const ctx = await freshTenant("CRM D Fresh");
    const d = await getCrmDashboard(ctx, {});
    expect(d.pipeline.name).toBe("Sales");
    expect(d.byStage).toHaveLength(6);
    expect(d.byStage.every((s) => s.count === 0 && s.totals.length === 0)).toBe(true);
    expect(d.wonLost).toHaveLength(6);
    expect(d.wonLost.every((m) => m.won === 0 && m.lost === 0 && m.wonTotals.length === 0)).toBe(true);
    expect(d.byOwner).toEqual([]);
    expect(d.activity.total).toBe(0);
    expect(d.activity.weeks).toHaveLength(8);
  });
});