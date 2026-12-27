import { sql } from "drizzle-orm";
import { ForbiddenError, NotFoundError, withTenant, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archivePipeline, createPipeline, getBoard, listPipelines, type Board, type PipelineView } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let admin: RequestContext;
let m1Own: RequestContext;
let other: RequestContext;
let p: PipelineView;

const USERS = ["crm-b-owner", "crm-b-m1", "crm-b-m2", "crm-b-other"];
let n = 0;

type DealRow = { owner: string; stage: string; amount?: bigint; currency?: string; archived?: boolean; companyId?: string };

/** Raw deals as orbit_app (never via createDeal: Task 3 is a parallel lane). */
async function insertDeals(ctx: RequestContext, pipelineId: string, rows: DealRow[]): Promise<void> {
  await withTenant(ctx.tenantId, async (tx) => {
    for (const r of rows) {
      await tx.execute(sql`insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, amount, currency, archived_at, company_id)
        values (gen_random_uuid(), ${ctx.tenantId}, ${r.owner}, ${`Deal ${++n}`}, ${pipelineId}, ${r.stage}, ${(r.amount ?? 0n).toString()}::bigint,
          ${r.currency ?? "USD"}, ${r.archived ? sql`now()` : null}, ${r.companyId ?? null})`);
    }
  });
}

async function freshTenant(name: string): Promise<RequestContext> {
  const { tenantId } = await createOrganization({ userId: "crm-b-owner", name });
  return mk("crm-b-owner", tenantId, "owner");
}

const col = (b: Board, name: string) => b.columns.find((c) => c.name === name)!;

beforeAll(async () => {
  env = await startEnv(USERS);
  const a = await createOrganization({ userId: "crm-b-owner", name: "CRM B A" });
  const b = await createOrganization({ userId: "crm-b-other", name: "CRM B B" });
  await addMember(env.owner, a.tenantId, "crm-b-m1");
  await addMember(env.owner, a.tenantId, "crm-b-m2");
  admin = mk("crm-b-owner", a.tenantId, "owner");
  // own-scope member who shares a team with m2: owner=team must still not widen the own read scope
  m1Own = {
    ...mk("crm-b-m1", a.tenantId, "member", ["crm-b-m2"]),
    grants: [
      { permission: "crm.deal.read", scope: "own" },
      { permission: "crm.deal.update", scope: "own" },
    ],
  };
  other = mk("crm-b-other", b.tenantId, "owner");
  p = (await listPipelines(admin, {}))[0]!;
  const [lead, qualified, proposal] = p.stages;
  await insertDeals(admin, p.id, [
    { owner: "crm-b-m1", stage: lead!.id, amount: 100n, currency: "USD" },
    { owner: "crm-b-m2", stage: lead!.id, amount: 250n, currency: "USD" },
    { owner: "crm-b-m1", stage: lead!.id, amount: 40n, currency: "EUR" },
    { owner: "crm-b-m2", stage: qualified!.id, amount: 7n, currency: "USD" },
    { owner: "crm-b-m1", stage: proposal!.id, amount: 999n, currency: "USD", archived: true },
  ]);
  // EUR may not be enabled for the tenant; the board reads stored rows and does not care.
});

afterAll(async () => {
  await stopEnv(env);
});

describe("getBoard", () => {
  it("columns in position order with counts", async () => {
    const b = await getBoard(admin, {});
    expect(b.pipeline).toEqual({ id: p.id, name: "Sales" });
    expect(b.pipelines).toEqual([{ id: p.id, name: "Sales" }]);
    expect(b.columns.map((c) => c.name)).toEqual(["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]);
    expect(b.columns.map((c) => c.count)).toEqual([3, 1, 0, 0, 0, 0]);
    expect(col(b, "Lead").cards).toHaveLength(3);
    expect(col(b, "Proposal")).toMatchObject({ count: 0, totals: [], cards: [] });
  });

  it("totals per currency", async () => {
    const b = await getBoard(admin, { pipelineId: p.id });
    expect(col(b, "Lead").totals).toEqual([
      { currency: "EUR", amount: 40n },
      { currency: "USD", amount: 350n },
    ]);
    expect(col(b, "Qualified").totals).toEqual([{ currency: "USD", amount: 7n }]);
  });

  it("cards carry money as bigint and canChange for an all-scope updater", async () => {
    const card = col(await getBoard(admin, {}), "Qualified").cards[0]!;
    expect(card).toMatchObject({ amount: 7n, currency: "USD", ownerId: "crm-b-m2", stageId: p.stages[1]!.id, companyId: null, companyName: null, canChange: true });
  });

  it("archived deals excluded", async () => {
    const b = await getBoard(admin, {});
    expect(col(b, "Proposal")).toMatchObject({ count: 0, totals: [], cards: [] });
  });

  it("cards carry company names the reader may see; own Directory scope hides another member's company", async () => {
    const q = await createPipeline(admin, { name: "Company names" });
    const [m1Co, m2Co] = await withTenant(admin.tenantId, async (tx) => {
      const ids: string[] = [];
      for (const [owner, name] of [["crm-b-m1", "Acme"], ["crm-b-m2", "Globex"]] as const) {
        const r = await tx.execute<{ id: string }>(
          sql`insert into companies (id, tenant_id, owner_id, name) values (gen_random_uuid(), ${admin.tenantId}, ${owner}, ${name}) returning id`,
        );
        ids.push(r.rows[0]!.id);
      }
      return ids;
    });
    await insertDeals(admin, q.id, [
      { owner: "crm-b-m1", stage: q.stages[0]!.id, companyId: m1Co },
      { owner: "crm-b-m1", stage: q.stages[0]!.id, companyId: m2Co },
    ]);
    const names = (b: Board) => b.columns[0]!.cards.map((c) => c.companyName).sort();
    expect(names(await getBoard(admin, { pipelineId: q.id }))).toEqual(["Acme", "Globex"]);
    const m1 = { ...m1Own, grants: [...m1Own.grants, { permission: "directory.company.read", scope: "own" as const }] };
    expect(names(await getBoard(m1, { pipelineId: q.id }))).toEqual(["Acme", null]);
  });

  it("member own scope: cards, counts and totals exclude m2's deals; owner=team does not widen", async () => {
    for (const owner of ["any", "me", "team"] as const) {
      const b = await getBoard(m1Own, { owner });
      const lead = col(b, "Lead");
      expect(lead.count, owner).toBe(2);
      expect(lead.cards.map((c) => c.ownerId), owner).toEqual(["crm-b-m1", "crm-b-m1"]);
      expect(lead.totals, owner).toEqual([
        { currency: "EUR", amount: 40n },
        { currency: "USD", amount: 100n },
      ]);
      expect(col(b, "Qualified"), owner).toMatchObject({ count: 0, totals: [], cards: [] });
      expect(lead.cards.every((c) => c.canChange)).toBe(true);
    }
  });

  it("owner=me narrows an all-scope reader; canChange follows the update scope", async () => {
    const b = await getBoard(admin, { owner: "me" });
    expect(b.columns.every((c) => c.count === 0)).toBe(true);
    const viewer = mk("crm-b-m1", admin.tenantId, "viewer"); // read all, no update
    const lead = col(await getBoard(viewer, {}), "Lead");
    expect(lead.count).toBe(3);
    expect(lead.cards.some((c) => c.canChange)).toBe(false);
  });

  it("caps cards per stage, count stays the full count", async () => {
    const ctx = await freshTenant("CRM B Cap");
    const q = (await listPipelines(ctx, {}))[0]!;
    await insertDeals(ctx, q.id, Array.from({ length: 30 }, () => ({ owner: "crm-b-owner", stage: q.stages[0]!.id, amount: 1n })));
    const b = await getBoard(ctx, { perStage: 25 });
    expect(col(b, "Lead").cards).toHaveLength(25);
    expect(col(b, "Lead").count).toBe(30);
    expect(col(b, "Lead").totals).toEqual([{ currency: "USD", amount: 30n }]);
    expect(col(await getBoard(ctx, {}), "Lead").cards).toHaveLength(25); // default
    await expect(getBoard(ctx, { perStage: 51 })).rejects.toMatchObject({ code: "validation" });
    await expect(getBoard(ctx, { perStage: 0 })).rejects.toMatchObject({ code: "validation" });
  });

  it("cards are ordered by updated_at desc, id desc", async () => {
    const ctx = await freshTenant("CRM B Order");
    const q = (await listPipelines(ctx, {}))[0]!;
    await insertDeals(ctx, q.id, [1, 2, 3].map(() => ({ owner: "crm-b-owner", stage: q.stages[0]!.id })));
    await asTenant(env.owner, ctx.tenantId, (c) =>
      c.query(
        // two rows tie on updated_at (id desc breaks it), one is older
        "update deals d set updated_at = now() - (x.rn / 2) * interval '1 minute' from (select id, row_number() over (order by id) rn from deals where tenant_id = $1) x where d.id = x.id",
        [ctx.tenantId],
      ),
    );
    const ids = await asTenant(env.owner, ctx.tenantId, (c) => c.query<{ id: string }>("select id from deals where tenant_id = $1 order by updated_at desc, id desc", [ctx.tenantId]));
    expect(col(await getBoard(ctx, {}), "Lead").cards.map((c) => c.id)).toEqual(ids.rows.map((r) => r.id));
  });

  it("big amounts sum exactly", async () => {
    const ctx = await freshTenant("CRM B Big");
    const q = (await listPipelines(ctx, {}))[0]!;
    await insertDeals(ctx, q.id, [1, 2, 3].map(() => ({ owner: "crm-b-owner", stage: q.stages[0]!.id, amount: 999999999999999n })));
    expect(col(await getBoard(ctx, {}), "Lead").totals).toEqual([{ currency: "USD", amount: 2999999999999997n }]);
  });

  it("other-tenant pipelineId raises NotFound", async () => {
    const foreign = (await listPipelines(other, {}))[0]!;
    await expect(getBoard(admin, { pipelineId: foreign.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("unknown or archived pipelineId raises NotFound", async () => {
    const ctx = await freshTenant("CRM B Archived");
    await expect(getBoard(ctx, { pipelineId: "00000000-0000-4000-8000-000000000000" })).rejects.toBeInstanceOf(NotFoundError);
    const q = await createPipeline(ctx, { name: "Old" });
    await archivePipeline(ctx, { id: q.id });
    await expect(getBoard(ctx, { pipelineId: q.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("fresh tenant, no pipelineId: default pipeline with 6 empty columns", async () => {
    const ctx = await freshTenant("CRM B Fresh");
    const b = await getBoard(ctx, {});
    expect(b.pipeline.name).toBe("Sales");
    expect(b.columns).toHaveLength(6);
    expect(b.columns.every((c) => c.count === 0 && c.cards.length === 0 && c.totals.length === 0)).toBe(true);
  });

  it("no pipelineId and a non-default default: picks the default, not the first by position", async () => {
    const ctx = await freshTenant("CRM B Pick Default");
    const q = await createPipeline(ctx, { name: "Second" });
    await asTenant(env.owner, ctx.tenantId, async (c) => {
      await c.query("update pipelines set is_default = false where is_default");
      await c.query("update pipelines set is_default = true where id = $1", [q.id]);
    });
    expect((await getBoard(ctx, {})).pipeline.name).toBe("Second");
  });

  it("no default pipeline (a non-default Sales blocked the seed): first active pipeline by position", async () => {
    const ctx = await freshTenant("CRM B No Default");
    await asTenant(env.owner, ctx.tenantId, async (c) => {
      for (const [name, position] of [["Zeta", 2], ["sales", 1]] as const) {
        const r = await c.query<{ id: string }>("insert into pipelines (id, tenant_id, name, position) values (gen_random_uuid(), $1, $2, $3) returning id", [ctx.tenantId, name, position]);
        await c.query("insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 'Only', 0, 0, 'open')", [ctx.tenantId, r.rows[0]!.id]);
      }
    });
    const b = await getBoard(ctx, {});
    expect(b.pipeline.name).toBe("sales");
    expect(b.pipelines.map((x) => x.name)).toEqual(["sales", "Zeta"]);
    expect(b.columns.map((c) => c.name)).toEqual(["Only"]);
  });

  it("no active pipeline at all raises NotFound", async () => {
    const ctx = await freshTenant("CRM B None");
    await listPipelines(ctx, {}); // seed
    await asTenant(env.owner, ctx.tenantId, (c) => c.query("update pipelines set archived_at = now()"));
    await expect(getBoard(ctx, {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it("needs crm.deal.read", async () => {
    await expect(getBoard({ ...admin, grants: [] }, {})).rejects.toBeInstanceOf(ForbiddenError);
  });
});
