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

type ActRow = { kind: "note" | "task"; owner?: string; ago?: string; archived?: boolean; subjectType?: "company" | "person" | "deal" };

/** Raw activities as orbit_app on one subject (default: a deal), created `ago` before now; satisfies the 0020 CHECKs. */
async function activities(ctx: RequestContext, subjectId: string, rows: ActRow[]): Promise<void> {
  await withTenant(ctx.tenantId, async (tx) => {
    for (const r of rows) {
      const task = r.kind === "task";
      await tx.execute(sql`insert into activities (id, tenant_id, created_at, subject_type, subject_id, kind, body, owner_id, title, due_date, archived_at)
        values (gen_random_uuid(), ${ctx.tenantId}, now() - ${r.ago ?? "0 seconds"}::interval, ${r.subjectType ?? "deal"}, ${subjectId}, ${r.kind},
          '{"text":"t"}'::jsonb, ${r.owner ?? OWNER}, ${task ? "Do it" : null}, ${task ? sql`current_date` : null}, ${r.archived ? sql`now()` : null})`);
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
    // 2 hours after the current month starts in Auckland: still last month in UTC. Not from the UTC month: on its last day Auckland is a month ahead.
    const edge = sql`(date_trunc('month', now() at time zone 'Pacific/Auckland') at time zone 'Pacific/Auckland') + interval '2 hours'`;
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
      grants: [
        { permission: "crm.deal.read", scope: "own" },
        { permission: "crm.note.read", scope: "all" },
      ],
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
    await activities(ctx, m1Lead!, [{ kind: "note", owner: M1 }, { kind: "note", owner: M2 }]);
    await activities(ctx, m1Won!, [{ kind: "note", owner: M1 }]);
    await activities(ctx, m2Lead!, [1, 2, 3, 4].map(() => ({ kind: "note" as const, owner: M2 }))); // another member's deal: must not count
    const d = await getCrmDashboard(m1Own, {});
    expect(d.byStage[0]).toMatchObject({ count: 2, totals: [{ currency: "USD", amount: 30n }] });
    expect(d.wonLost[5]).toMatchObject({ won: 1, wonTotals: [{ currency: "USD", amount: 30n }] });
    expect(d.byOwner).toEqual([{ ownerId: M1, count: 2, totals: [{ currency: "USD", amount: 30n }] }]);
    expect(d.activity.total).toBe(3);
  });

  it("activity counts notes and tasks on visible deals of the pipeline per week; excludes other pipelines, archived activities, company subjects and audit rows", async () => {
    const ctx = await freshTenant("CRM D Activity");
    const p = await pipelineOf(ctx);
    const q = await createPipeline(ctx, { name: "Second pipeline" });
    const [d1, archivedDeal] = await insertDeals(ctx, p.id, [{ owner: OWNER, stage: stage(p, "Lead") }, { owner: OWNER, stage: stage(p, "Lead"), archived: true }]);
    const [d2] = await insertDeals(ctx, q.id, [{ owner: OWNER, stage: q.stages[0]!.id }]);
    await activities(ctx, d1!, [{ kind: "note" }, { kind: "task" }, { kind: "note", ago: "3 weeks" }, { kind: "note", ago: "9 weeks" }]);
    await activities(ctx, d1!, [{ kind: "note", archived: true }, { kind: "task", archived: true }]);
    await activities(ctx, archivedDeal!, [{ kind: "note" }]); // archived deals still count: the work happened
    await activities(ctx, d1!, [{ kind: "note", subjectType: "company" }, { kind: "task", subjectType: "person" }]); // same id, not a deal
    await activities(ctx, d2!, [{ kind: "note" }, { kind: "task" }]);
    await audit(ctx, "deal", d1!, "0 seconds", 5);
    const d = await getCrmDashboard(ctx, {});
    expect(d.activity.weeks).toHaveLength(8);
    expect(d.activity.weeks[7]!.count).toBe(3);
    expect(d.activity.weeks[4]!.count).toBe(1);
    expect(d.activity.total).toBe(4);
    expect((await getCrmDashboard(ctx, { pipelineId: q.id })).activity.total).toBe(2);
  });

  it("own-scope member counts only activities on own deals, within the kind read scopes", async () => {
    const ctx = await freshTenant("CRM D Activity Own", [M1, M2]);
    const p = await pipelineOf(ctx);
    const [m1Deal] = await insertDeals(ctx, p.id, [{ owner: M1, stage: stage(p, "Lead") }]);
    const [m2Deal] = await insertDeals(ctx, p.id, [{ owner: M2, stage: stage(p, "Lead") }]);
    await activities(ctx, m1Deal!, [
      { kind: "note", owner: M1 },
      { kind: "note", owner: M2 }, // crm.note.read all: counts
      { kind: "task", owner: M1 },
      { kind: "task", owner: M2 }, // crm.task.read own: someone else's task does not count
    ]);
    await activities(ctx, m2Deal!, [{ kind: "note", owner: M1 }, { kind: "task", owner: M1 }]); // deal not visible: nothing counts
    const m1: RequestContext = {
      ...mk(M1, ctx.tenantId, "member", [M2]),
      grants: [
        { permission: "crm.deal.read", scope: "own" },
        { permission: "crm.note.read", scope: "all" },
        { permission: "crm.task.read", scope: "own" },
      ],
    };
    expect((await getCrmDashboard(m1, {})).activity.total).toBe(3);
    expect((await getCrmDashboard({ ...m1, grants: [{ permission: "crm.deal.read", scope: "own" }] }, {})).activity.total).toBe(0);
    expect((await getCrmDashboard(ctx, {})).activity.total).toBe(6);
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