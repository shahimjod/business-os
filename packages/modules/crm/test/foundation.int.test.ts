import pg from "pg";
import { defaultRoleGrants, ForbiddenError, withTenant, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureDefaultPipeline } from "../src/internal";
import { listPipelines, type PipelineView } from "../src/service";
import { asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let app: pg.Pool;
let worker: pg.Pool;
let a: RequestContext;
let b: RequestContext;

const USERS = ["crm-f-owner", "crm-f-other", "crm-f-fresh"];

/** Inserts a pipeline with one open stage under the client's tenant; returns their ids. */
async function pipelineWithStage(c: pg.PoolClient, tenantId: string, name: string): Promise<{ pipelineId: string; stageId: string }> {
  const p = await c.query<{ id: string }>("insert into pipelines (id, tenant_id, name) values (gen_random_uuid(), $1, $2) returning id", [tenantId, name]);
  const pipelineId = p.rows[0]!.id;
  const s = await c.query<{ id: string }>(
    "insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, probability_bps, kind) values (gen_random_uuid(), $1, $2, 'S', 0, 0, 'open') returning id",
    [tenantId, pipelineId],
  );
  return { pipelineId, stageId: s.rows[0]!.id };
}

const insertDeal = (c: pg.PoolClient, v: { tenantId: string; pipelineId: string; stageId: string; companyId?: string; status?: string }) =>
  c.query(
    "insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency, company_id, status) values (gen_random_uuid(), $1, 'crm-f-owner', 'D', $2, $3, 'USD', $4, $5)",
    [v.tenantId, v.pipelineId, v.stageId, v.companyId ?? null, v.status ?? "open"],
  );

beforeAll(async () => {
  env = await startEnv(USERS);
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  const ta = await createOrganization({ userId: "crm-f-owner", name: "CRM F A" });
  const tb = await createOrganization({ userId: "crm-f-other", name: "CRM F B" });
  a = mk("crm-f-owner", ta.tenantId, "owner");
  b = mk("crm-f-other", tb.tenantId, "owner");
});

afterAll(async () => {
  await app.end();
  await worker.end();
  await stopEnv(env);
});

describe("crm tables: grants and constraints", () => {
  it("orbit_app cannot delete deals, stages or pipelines", async () => {
    for (const t of ["deals", "pipeline_stages", "pipelines"]) {
      await expect(asTenant(app, a.tenantId, (c) => c.query(`delete from ${t}`)), t).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("orbit_worker cannot write crm tables", async () => {
    for (const t of ["deals", "pipeline_stages", "pipelines"]) {
      await expect(worker.query(`delete from ${t}`), `${t} delete`).rejects.toMatchObject({ code: "42501" });
      await expect(worker.query(`update ${t} set updated_at = now()`), `${t} update`).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      worker.query("insert into pipelines (id, tenant_id, name) values (gen_random_uuid(), $1, 'W')", [a.tenantId]),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("deal stage must belong to its pipeline", async () => {
    await expect(
      asTenant(app, a.tenantId, async (c) => {
        const p1 = await pipelineWithStage(c, a.tenantId, "P1");
        const p2 = await pipelineWithStage(c, a.tenantId, "P2");
        await insertDeal(c, { tenantId: a.tenantId, pipelineId: p1.pipelineId, stageId: p2.stageId });
      }),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("deal cannot reference another tenant's company", async () => {
    const foreign = await asTenant(env.owner, b.tenantId, (c) =>
      c.query<{ id: string }>("insert into companies (id, tenant_id, owner_id, name) values (gen_random_uuid(), $1, 'crm-f-other', 'B Co') returning id", [b.tenantId]),
    );
    await expect(
      asTenant(app, a.tenantId, async (c) => {
        const p = await pipelineWithStage(c, a.tenantId, "PX");
        await insertDeal(c, { tenantId: a.tenantId, ...p, companyId: foreign.rows[0]!.id });
      }),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("closed consistency check: won needs closed_at", async () => {
    await expect(
      asTenant(app, a.tenantId, async (c) => {
        const p = await pipelineWithStage(c, a.tenantId, "PC");
        await insertDeal(c, { tenantId: a.tenantId, ...p, status: "won" });
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("a valid deal inserts (the constraints above are not vacuous)", async () => {
    await asTenant(app, a.tenantId, async (c) => {
      const p = await pipelineWithStage(c, a.tenantId, "PV");
      await insertDeal(c, { tenantId: a.tenantId, ...p });
    });
  });
});

describe("default pipeline", () => {
  const seedCounts = (tenantId: string) =>
    asTenant(env.owner, tenantId, async (c) => ({
      pipelines: (await c.query("select 1 from pipelines")).rowCount,
      stages: (await c.query("select 1 from pipeline_stages")).rowCount,
      audits: (await c.query("select 1 from audit_log where action = 'pipeline.seeded'")).rowCount,
    }));

  it("ensureDefaultPipeline seeds once under concurrency (the loser blocks on the index, then inserts nothing)", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-f-fresh", name: "CRM F Fresh" });
    const ctx = mk("crm-f-fresh", tenantId, "owner");
    let second: Promise<PipelineView[]> | undefined;
    let settled = false;
    // Hold the first seed uncommitted while the second request runs: it must wait on pipelines_tenant_default_uq.
    await withTenant(tenantId, async (tx) => {
      await ensureDefaultPipeline(tx, ctx);
      second = listPipelines(ctx, {}).finally(() => void (settled = true));
      await new Promise((r) => setTimeout(r, 300));
      expect(settled, "second call must block until the first commits").toBe(false);
    });
    const r2 = await second!;
    for (const r of [r2, await listPipelines(ctx, {})]) {
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({ name: "Sales", isDefault: true });
      expect(r[0]!.stages.map((s) => s.name)).toEqual(["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]);
      expect(r[0]!.stages.map((s) => s.kind)).toEqual(["open", "open", "open", "open", "won", "lost"]);
      expect(r[0]!.stages.map((s) => s.probabilityBps)).toEqual([1000, 2500, 5000, 7500, 10000, 0]);
    }
    expect(await seedCounts(tenantId)).toEqual({ pipelines: 1, stages: 6, audits: 1 });
  });

  it("an active non-default pipeline named Sales does not break the seed: no default is created, the call succeeds", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-f-fresh", name: "CRM F Name Clash" });
    const ctx = mk("crm-f-fresh", tenantId, "owner");
    await asTenant(env.owner, tenantId, (c) => c.query("insert into pipelines (id, tenant_id, name) values (gen_random_uuid(), $1, 'sales')", [tenantId]));
    for (let i = 0; i < 2; i++) {
      const r = await listPipelines(ctx, {});
      expect(r.map((p) => ({ name: p.name, isDefault: p.isDefault }))).toEqual([{ name: "sales", isDefault: false }]);
    }
    expect(await seedCounts(tenantId)).toEqual({ pipelines: 1, stages: 0, audits: 0 });
  });

  it("a tenant with pipelines but no default is never seeded (seed only when it has no pipeline rows at all)", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-f-fresh", name: "CRM F No Default" });
    const ctx = mk("crm-f-fresh", tenantId, "owner");
    await asTenant(env.owner, tenantId, (c) => c.query("insert into pipelines (id, tenant_id, name, archived_at) values (gen_random_uuid(), $1, 'Old', now())", [tenantId]));
    expect(await listPipelines(ctx, {})).toEqual([]);
    expect(await seedCounts(tenantId)).toEqual({ pipelines: 1, stages: 0, audits: 0 });
  });

  it("an archived default pipeline is never re-seeded", async () => {
    const { tenantId } = await createOrganization({ userId: "crm-f-fresh", name: "CRM F Archived" });
    const ctx = mk("crm-f-fresh", tenantId, "owner");
    await listPipelines(ctx, {});
    await asTenant(env.owner, tenantId, (c) => c.query("update pipelines set archived_at = now()"));
    expect(await listPipelines(ctx, {})).toEqual([]);
    const all = await listPipelines(ctx, { includeArchived: true });
    expect(all.map((p) => p.name)).toEqual(["Sales"]);
  });

  it("listPipelines needs crm.deal.read", async () => {
    await expect(listPipelines({ ...a, grants: [] }, {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("a viewer can list pipelines", async () => {
    expect((await listPipelines({ ...a, grants: defaultRoleGrants("viewer") }, {})).length).toBeGreaterThanOrEqual(1);
  });
});

describe("crm default grants", () => {
  it("member writes own deals and cannot manage pipelines; viewer only reads", () => {
    const member = defaultRoleGrants("member").filter((g) => /^crm\.(deal|pipeline)\./.test(g.permission));
    expect(member).toEqual(
      expect.arrayContaining([
        { permission: "crm.deal.read", scope: "all" },
        { permission: "crm.deal.create", scope: "own" },
        { permission: "crm.deal.update", scope: "own" },
        { permission: "crm.deal.archive", scope: "own" },
      ]),
    );
    expect(member).toHaveLength(4);
    expect(member.map((g) => g.permission)).not.toContain("crm.pipeline.manage");
    expect(defaultRoleGrants("viewer").filter((g) => /^crm\.(deal|pipeline)\./.test(g.permission))).toEqual([{ permission: "crm.deal.read", scope: "all" }]);
  });
});
