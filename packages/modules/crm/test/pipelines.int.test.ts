import { sql } from "drizzle-orm";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addStage,
  archivePipeline,
  archiveStage,
  createPipeline,
  listPipelines,
  renamePipeline,
  reorderStages,
  setDefaultPipeline,
  updateStage,
  type PipelineView,
} from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let admin: RequestContext;
let member: RequestContext;
let reader: RequestContext;
let other: RequestContext;

const USERS = ["crm-p-owner", "crm-p-member", "crm-p-other"];
let n = 0;
const uniq = (s: string) => `${s} ${++n}`;

/** A fresh tenant with its owner context (each invariant test gets clean pipelines). */
async function freshTenant(): Promise<RequestContext> {
  const { tenantId } = await createOrganization({ userId: "crm-p-owner", name: uniq("CRM P") });
  return mk("crm-p-owner", tenantId, "owner");
}

/** Raw active deal as orbit_app (never via createDeal: Task 3 is a parallel lane). */
async function insertDeal(ctx: RequestContext, pipelineId: string, stageId: string, archived = false): Promise<void> {
  await withTenant(ctx.tenantId, (tx) =>
    tx.execute(sql`insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency, archived_at)
      values (gen_random_uuid(), ${ctx.tenantId}, ${ctx.userId}, 'D', ${pipelineId}, ${stageId}, 'USD', ${archived ? sql`now()` : null})`),
  );
}

const sideEffects = (tenantId: string) =>
  asTenant(env.owner, tenantId, async (c) => ({
    audits: Number((await c.query("select count(*) from audit_log where action like 'pipeline.%' or action like 'stage.%'")).rows[0].count),
    events: Number((await c.query("select count(*) from outbox_events where type = 'crm.pipeline.changed'")).rows[0].count),
  }));

const defaults = (tenantId: string) =>
  asTenant(env.owner, tenantId, async (c) => (await c.query<{ name: string }>("select name from pipelines where is_default")).rows.map((r) => r.name));

const sales = async (ctx: RequestContext): Promise<PipelineView> => (await listPipelines(ctx, {})).find((p) => p.isDefault)!;

beforeAll(async () => {
  env = await startEnv(USERS);
  const a = await createOrganization({ userId: "crm-p-owner", name: "CRM P A" });
  const b = await createOrganization({ userId: "crm-p-other", name: "CRM P B" });
  await addMember(env.owner, a.tenantId, "crm-p-member");
  admin = mk("crm-p-owner", a.tenantId, "owner");
  member = mk("crm-p-member", a.tenantId, "member");
  reader = { ...member, grants: [{ permission: "crm.deal.read", scope: "all" }] };
  other = mk("crm-p-other", b.tenantId, "owner");
});

afterAll(async () => {
  await stopEnv(env);
});

describe("permissions", () => {
  it("member cannot create pipeline", async () => {
    await expect(createPipeline(member, { name: "Nope" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("crm.pipeline.manage gates every pipeline and stage write; a reader can still list", async () => {
    const p = await sales(admin);
    const s = p.stages[0]!;
    const writes = [
      () => createPipeline(reader, { name: "X" }),
      () => renamePipeline(reader, { id: p.id, name: "X" }),
      () => archivePipeline(reader, { id: p.id }),
      () => setDefaultPipeline(reader, { id: p.id }),
      () => addStage(reader, { pipelineId: p.id, name: "X", probabilityBps: 0, kind: "open" }),
      () => updateStage(reader, { id: s.id, name: "X" }),
      () => reorderStages(reader, { pipelineId: p.id, ids: p.stages.map((x) => x.id) }),
      () => archiveStage(reader, { id: s.id }),
    ];
    for (const w of writes) await expect(w()).rejects.toBeInstanceOf(ForbiddenError);
    expect((await listPipelines(reader, {})).length).toBeGreaterThan(0);
  });
});

describe("pipelines", () => {
  it("createPipeline defaults to the 6 default stages, appended after existing pipelines, not default", async () => {
    const ctx = await freshTenant();
    const p = await createPipeline(ctx, { name: "Renewals" });
    expect(p).toMatchObject({ name: "Renewals", isDefault: false });
    expect(p.stages.map((s) => s.name)).toEqual(["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]);
    expect((await listPipelines(ctx, {})).map((x) => x.name)).toEqual(["Sales", "Renewals"]);
  });

  it("createPipeline with custom stages needs an open, a won and a lost stage", async () => {
    const ctx = await freshTenant();
    await expect(
      createPipeline(ctx, { name: "Bad", stages: [{ name: "A", probabilityBps: 0, kind: "open" }, { name: "W", probabilityBps: 10000, kind: "won" }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    const p = await createPipeline(ctx, {
      name: "Good",
      stages: [
        { name: "A", probabilityBps: 0, kind: "open" },
        { name: "W", probabilityBps: 10000, kind: "won" },
        { name: "L", probabilityBps: 0, kind: "lost" },
      ],
    });
    expect(p.stages.map((s) => [s.name, s.position])).toEqual([["A", 0], ["W", 1], ["L", 2]]);
  });

  it("rename to an existing name (case-insensitive) raises pipeline_name_taken", async () => {
    const ctx = await freshTenant();
    const p = await createPipeline(ctx, { name: "Partners" });
    await expect(renamePipeline(ctx, { id: p.id, name: "SALES" })).rejects.toThrow(new ConflictError("pipeline_name_taken"));
    await expect(createPipeline(ctx, { name: "partners" })).rejects.toThrow(new ConflictError("pipeline_name_taken"));
    expect((await renamePipeline(ctx, { id: p.id, name: "Channel" })).name).toBe("Channel");
    expect((await renamePipeline(ctx, { id: p.id, name: "channel" })).name).toBe("channel"); // its own name in a new case is fine
  });

  it("21st active pipeline raises ValidationError", async () => {
    const ctx = await freshTenant();
    for (let i = 2; i <= 20; i++) await createPipeline(ctx, { name: `P${i}` });
    await expect(createPipeline(ctx, { name: "P21" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("archivePipeline of the last active pipeline raises last_pipeline", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    await expect(archivePipeline(ctx, { id: p.id })).rejects.toThrow(new ConflictError("last_pipeline"));
    expect((await listPipelines(ctx, {})).map((x) => x.id)).toEqual([p.id]);
  });

  it("archivePipeline with an active deal raises stage_has_deals; an archived deal does not block", async () => {
    const ctx = await freshTenant();
    const p = await createPipeline(ctx, { name: "Side" });
    await insertDeal(ctx, p.id, p.stages[0]!.id, true);
    const q = await createPipeline(ctx, { name: "Busy" });
    await insertDeal(ctx, q.id, q.stages[1]!.id);
    await expect(archivePipeline(ctx, { id: q.id })).rejects.toThrow(new ConflictError("stage_has_deals"));
    await archivePipeline(ctx, { id: p.id });
    expect((await listPipelines(ctx, {})).map((x) => x.name)).toEqual(["Sales", "Busy"]);
  });

  it("archivePipeline archives its active stages too, so no deal write can find them", async () => {
    const ctx = await freshTenant();
    const q = await createPipeline(ctx, { name: "Retired" });
    await archivePipeline(ctx, { id: q.id });
    const rows = await asTenant(env.owner, ctx.tenantId, (c) =>
      c.query<{ archived: boolean }>("select archived_at is not null as archived from pipeline_stages where pipeline_id = $1", [q.id]),
    );
    expect(rows.rows).toHaveLength(6);
    expect(rows.rows.every((r) => r.archived)).toBe(true);
    const lookup = await withTenant(ctx.tenantId, (tx) =>
      tx.execute(sql`select id from pipeline_stages where pipeline_id = ${q.id} and archived_at is null for share`),
    );
    expect(lookup.rows).toEqual([]);
  });

  it("concurrent creates: the waiter re-reads, so a duplicate name is a ConflictError and positions stay distinct", async () => {
    const ctx = await freshTenant();
    await listPipelines(ctx, {}); // seed outside the race
    const same = await Promise.allSettled([createPipeline(ctx, { name: "Twin" }), createPipeline(ctx, { name: "twin" })]);
    expect(same.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = same.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toEqual(new ConflictError("pipeline_name_taken"));
    await Promise.all([createPipeline(ctx, { name: "A" }), createPipeline(ctx, { name: "B" })]);
    const pos = await asTenant(env.owner, ctx.tenantId, (c) => c.query<{ position: number }>("select position from pipelines order by position"));
    expect(new Set(pos.rows.map((r) => r.position)).size).toBe(pos.rows.length);
  });

  it("archiving the default pipeline moves the default to the first remaining active pipeline (never zero defaults)", async () => {
    const ctx = await freshTenant();
    const s = await sales(ctx);
    await createPipeline(ctx, { name: "Next" });
    await createPipeline(ctx, { name: "Later" });
    await archivePipeline(ctx, { id: s.id });
    expect(await defaults(ctx.tenantId)).toEqual(["Next"]);
    expect((await listPipelines(ctx, {})).map((x) => [x.name, x.isDefault])).toEqual([["Next", true], ["Later", false]]);
  });

  it("setDefaultPipeline moves the single default atomically; archived or foreign ids are NotFound", async () => {
    const ctx = await freshTenant();
    const p = await createPipeline(ctx, { name: "Other" });
    const r = await setDefaultPipeline(ctx, { id: p.id });
    expect(r).toMatchObject({ id: p.id, isDefault: true });
    expect(await defaults(ctx.tenantId)).toEqual(["Other"]);
    await setDefaultPipeline(ctx, { id: p.id }); // idempotent
    expect(await defaults(ctx.tenantId)).toEqual(["Other"]);
    const foreign = await sales(other);
    await expect(setDefaultPipeline(ctx, { id: foreign.id })).rejects.toBeInstanceOf(NotFoundError);
    const gone = await createPipeline(ctx, { name: "Gone" });
    await archivePipeline(ctx, { id: gone.id });
    await expect(setDefaultPipeline(ctx, { id: gone.id })).rejects.toBeInstanceOf(NotFoundError);
    expect(await defaults(ctx.tenantId)).toEqual(["Other"]);
  });

  it("concurrent setDefault calls still leave exactly one default", async () => {
    const ctx = await freshTenant();
    const x = await createPipeline(ctx, { name: "X" });
    const y = await createPipeline(ctx, { name: "Y" });
    await Promise.all([setDefaultPipeline(ctx, { id: x.id }), setDefaultPipeline(ctx, { id: y.id })]);
    expect(await defaults(ctx.tenantId)).toHaveLength(1);
  });

  it("other-tenant pipeline ids are NotFound for every write", async () => {
    const foreign = await sales(other);
    await expect(renamePipeline(admin, { id: foreign.id, name: "Hijack" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archivePipeline(admin, { id: foreign.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(addStage(admin, { pipelineId: foreign.id, name: "X", probabilityBps: 0, kind: "open" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateStage(admin, { id: foreign.stages[0]!.id, name: "X" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveStage(admin, { id: foreign.stages[0]!.id })).rejects.toBeInstanceOf(NotFoundError);
    expect((await sales(other)).name).toBe("Sales");
  });
});

describe("stages", () => {
  it("addStage appends at max position + 1", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    const s = await addStage(ctx, { pipelineId: p.id, name: "Demo", probabilityBps: 4000, kind: "open" });
    expect(s).toMatchObject({ name: "Demo", position: 6, probabilityBps: 4000, kind: "open" });
  });

  it("21st stage raises ValidationError", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    for (let i = 7; i <= 20; i++) await addStage(ctx, { pipelineId: p.id, name: `S${i}`, probabilityBps: 0, kind: "open" });
    await expect(addStage(ctx, { pipelineId: p.id, name: "S21", probabilityBps: 0, kind: "open" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("updateStage changes name and probability; kind is immutable", async () => {
    const ctx = await freshTenant();
    const s = (await sales(ctx)).stages[0]!;
    expect(await updateStage(ctx, { id: s.id, name: "Inbound", probabilityBps: 500 })).toMatchObject({ id: s.id, name: "Inbound", probabilityBps: 500, kind: "open" });
    await expect(updateStage(ctx, { id: s.id, kind: "won" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("updateStage needs name or probabilityBps; an empty update writes nothing", async () => {
    const ctx = await freshTenant();
    const s = (await sales(ctx)).stages[0]!;
    const before = await sideEffects(ctx.tenantId);
    await expect(updateStage(ctx, { id: s.id })).rejects.toBeInstanceOf(ValidationError);
    expect(await sideEffects(ctx.tenantId)).toEqual(before);
  });

  it("a stage holding active deals can never change kind (open deals must not sit in a won stage)", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    const lead = p.stages[0]!;
    await insertDeal(ctx, p.id, lead.id);
    for (const kind of ["won", "lost"]) {
      await expect(updateStage(ctx, { id: lead.id, kind })).rejects.toBeInstanceOf(ValidationError);
      await expect(updateStage(ctx, { id: lead.id, name: "Renamed", kind })).rejects.toBeInstanceOf(ValidationError);
    }
    const after = (await sales(ctx)).stages[0]!;
    expect(after).toMatchObject({ id: lead.id, name: "Lead", kind: "open" });
    const deal = await asTenant(env.owner, ctx.tenantId, (c) => c.query("select status, stage_id from deals where tenant_id = $1", [ctx.tenantId]));
    expect(deal.rows).toEqual([{ status: "open", stage_id: lead.id }]);
  });

  it("reorderStages sets positions in the given order", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    const ids = p.stages.map((s) => s.id).reverse();
    const r = await reorderStages(ctx, { pipelineId: p.id, ids });
    expect(r.map((s) => s.id)).toEqual(ids);
    expect(r.map((s) => s.position)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("reorderStages with a missing or foreign id raises ValidationError", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    const ids = p.stages.map((s) => s.id);
    const foreign = (await sales(other)).stages[0]!.id;
    await expect(reorderStages(ctx, { pipelineId: p.id, ids: ids.slice(1) })).rejects.toBeInstanceOf(ValidationError);
    await expect(reorderStages(ctx, { pipelineId: p.id, ids: [...ids.slice(1), foreign] })).rejects.toBeInstanceOf(ValidationError);
    await expect(reorderStages(ctx, { pipelineId: p.id, ids: [...ids.slice(1), ids[1]!] })).rejects.toBeInstanceOf(ValidationError);
    expect((await sales(ctx)).stages.map((s) => s.id)).toEqual(ids);
  });

  it("archiveStage with an active deal raises stage_has_deals", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    await insertDeal(ctx, p.id, p.stages[1]!.id);
    await expect(archiveStage(ctx, { id: p.stages[1]!.id })).rejects.toThrow(new ConflictError("stage_has_deals"));
    expect((await sales(ctx)).stages).toHaveLength(6);
  });

  it("archiving the only won stage raises last_won_stage; the same for lost and open", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    const by = (k: string) => p.stages.filter((s) => s.kind === k);
    await expect(archiveStage(ctx, { id: by("won")[0]!.id })).rejects.toThrow(new ConflictError("last_won_stage"));
    await expect(archiveStage(ctx, { id: by("lost")[0]!.id })).rejects.toThrow(new ConflictError("last_lost_stage"));
    const open = by("open");
    for (const s of open.slice(1)) await archiveStage(ctx, { id: s.id });
    await expect(archiveStage(ctx, { id: open[0]!.id })).rejects.toThrow(new ConflictError("last_open_stage"));
    expect((await sales(ctx)).stages.map((s) => s.name)).toEqual(["Lead", "Won", "Lost"]);
    // a second won stage makes the first archivable
    const w2 = await addStage(ctx, { pipelineId: p.id, name: "Won 2", probabilityBps: 10000, kind: "won" });
    await archiveStage(ctx, { id: by("won")[0]!.id });
    expect((await sales(ctx)).stages.map((s) => s.id)).toContain(w2.id);
  });
});

describe("archive vs a concurrent deal write", () => {
  /** Simulates Task 3's create/move: FOR SHARE on the pipeline and the target stage, then a deal insert, committed after `fn` has started. */
  async function racingDealInsert(ctx: RequestContext, pipelineId: string, stageId: string, fn: () => Promise<unknown>): Promise<{ archive: Promise<unknown> }> {
    let archive: Promise<unknown> | undefined;
    let settled = false;
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.execute(sql`select 1 from pipelines where id = ${pipelineId} for share`); // agreed order: pipeline, then stage
      await tx.execute(sql`select 1 from pipeline_stages where id = ${stageId} for share`);
      archive = fn().finally(() => void (settled = true));
      archive.catch(() => undefined);
      await new Promise((r) => setTimeout(r, 300));
      expect(settled, "archive must wait for the deal write to commit").toBe(false);
      await tx.execute(sql`insert into deals (id, tenant_id, owner_id, name, pipeline_id, stage_id, currency)
        values (gen_random_uuid(), ${ctx.tenantId}, ${ctx.userId}, 'Racer', ${pipelineId}, ${stageId}, 'USD')`);
    });
    return { archive: archive! }; // wrapped: an async function would otherwise adopt (await) the promise
  }

  it("archiveStage waits on a FOR SHARE stage lock, then sees the new deal", async () => {
    const ctx = await freshTenant();
    const p = await sales(ctx);
    const stage = p.stages[1]!;
    const { archive } = await racingDealInsert(ctx, p.id, stage.id, () => archiveStage(ctx, { id: stage.id }));
    await expect(archive).rejects.toThrow(new ConflictError("stage_has_deals"));
    expect((await sales(ctx)).stages.map((s) => s.id)).toContain(stage.id);
  });

  it("archivePipeline waits on a FOR SHARE stage lock, then sees the new deal", async () => {
    const ctx = await freshTenant();
    const q = await createPipeline(ctx, { name: "Racing" });
    const { archive } = await racingDealInsert(ctx, q.id, q.stages[0]!.id, () => archivePipeline(ctx, { id: q.id }));
    await expect(archive).rejects.toThrow(new ConflictError("stage_has_deals"));
    expect((await listPipelines(ctx, {})).map((x) => x.id)).toContain(q.id);
  });
});

describe("side effects", () => {
  it("every successful mutation writes one audit row and one crm.pipeline.changed event; a refused one writes none", async () => {
    const ctx = await freshTenant();
    await listPipelines(ctx, {}); // seed first: its own audit row is not a mutation of this API
    const base = await sideEffects(ctx.tenantId);
    let expected = 0;
    const step = async <T>(fn: () => Promise<T>): Promise<T> => {
      const r = await fn();
      expected++;
      expect(await sideEffects(ctx.tenantId)).toEqual({ audits: base.audits + expected, events: base.events + expected });
      return r;
    };
    const p = await step(() => createPipeline(ctx, { name: "Fx" }));
    await step(() => renamePipeline(ctx, { id: p.id, name: "Fx2" }));
    await step(() => setDefaultPipeline(ctx, { id: p.id }));
    const s = await step(() => addStage(ctx, { pipelineId: p.id, name: "Extra", probabilityBps: 0, kind: "open" }));
    await step(() => updateStage(ctx, { id: s.id, name: "Extra 2" }));
    await step(async () => reorderStages(ctx, { pipelineId: p.id, ids: (await listPipelines(ctx, {})).find((x) => x.id === p.id)!.stages.map((x) => x.id).reverse() }));
    await step(() => archiveStage(ctx, { id: s.id }));
    await step(() => archivePipeline(ctx, { id: p.id }));
    await expect(archivePipeline(ctx, { id: (await listPipelines(ctx, {}))[0]!.id })).rejects.toBeInstanceOf(ConflictError);
    expect(await sideEffects(ctx.tenantId)).toEqual({ audits: base.audits + expected, events: base.events + expected });
    const ev = await asTenant(env.owner, ctx.tenantId, (c) => c.query("select payload from outbox_events where type = 'crm.pipeline.changed' order by created_at limit 1"));
    expect(ev.rows[0].payload).toEqual({ tenantId: ctx.tenantId, pipelineId: p.id, action: "created" });
  });
});

describe("NUL characters", () => {
  it("are rejected in pipeline and stage names", async () => {
    const ctx = await freshTenant();
    await expect(createPipeline(ctx, { name: "a\u0000b" })).rejects.toBeInstanceOf(ValidationError);
    const p = await createPipeline(ctx, { name: "Nul stages" });
    await expect(addStage(ctx, { pipelineId: p.id, name: "a\u0000b", probabilityBps: 0, kind: "open" })).rejects.toBeInstanceOf(ValidationError);
  });
});
