import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { deals, pipelines, pipelineStages } from "@orbit/db";
import { ConflictError, defineMutation, NotFoundError, type AppTx, type AuditEntry, type RequestContext } from "@orbit/core";
import { z } from "zod";
import { CRM_PIPELINE_CHANGED } from "./events";
import { DEFAULT_PIPELINE, ensureDefaultPipeline, invalid } from "./internal";
import { loadStages, type PipelineView, type StageView } from "./pipelines-read";
import { noNul } from "./view-schema";

const MAX_PIPELINES = 20;
const MAX_STAGES = 20;
const PERMISSION = "crm.pipeline.manage";

const pipelineName = z.string().trim().min(1).max(80).refine(noNul);
const stageInput = z.object({
  name: z.string().trim().min(1).max(60).refine(noNul),
  probabilityBps: z.number().int().min(0).max(10000),
  kind: z.enum(["open", "won", "lost"]),
});
const idInput = z.object({ id: z.uuid() });

type Pipeline = typeof pipelines.$inferSelect;
type Stage = typeof pipelineStages.$inferSelect;
type Fx = { emit: (type: string, payload: unknown) => void; audit: (e: AuditEntry) => void };

/**
 * Locks every active pipeline of the tenant, by position. Every pipeline write takes this lock first,
 * so the limit, last-pipeline, name and default checks below cannot race each other.
 */
async function lockPipelines(tx: AppTx, ctx: RequestContext): Promise<Pipeline[]> {
  await ensureDefaultPipeline(tx, ctx); // a fresh tenant gets "Sales" before its first own pipeline, so it keeps a default
  const active = () => tx.select().from(pipelines).where(isNull(pipelines.archivedAt)).orderBy(asc(pipelines.position), asc(pipelines.id));
  await active().for("update");
  // Re-read in a new statement: after waiting on the lock, READ COMMITTED still hides rows a concurrent tx inserted.
  return active();
}

/** Backstop for a name race the lock missed: the unique index pipelines_tenant_name_uq becomes the API's conflict. */
const mapNameTaken =
  <A extends unknown[], R>(fn: (...a: A) => Promise<R>) =>
  async (...a: A): Promise<R> => {
    try {
      return await fn(...a);
    } catch (e) {
      const c = (e as { cause?: { code?: string; constraint?: string } }).cause;
      if (c?.code === "23505" && c.constraint === "pipelines_tenant_name_uq") throw new ConflictError("pipeline_name_taken");
      throw e;
    }
  };

const find = (rows: Pipeline[], id: string): Pipeline => {
  const p = rows.find((r) => r.id === id);
  if (!p) throw new NotFoundError("pipeline"); // archived, unknown and other-tenant (RLS) look the same
  return p;
};

/** Active pipeline locked for a stage write; stage writes on one pipeline serialise on this row. */
async function lockPipeline(tx: AppTx, id: string, entity = "pipeline"): Promise<Pipeline> {
  const [p] = await tx.select().from(pipelines).where(and(eq(pipelines.id, id), isNull(pipelines.archivedAt))).for("update");
  if (!p) throw new NotFoundError(entity);
  return p;
}

/**
 * Active stage, locked FOR UPDATE after its (active) pipeline: lock order pipeline then stage, as in archivePipeline.
 * Task 3's deal create/move takes FOR SHARE on the target stage, so an archive waits for it and then sees its deal.
 */
async function lockStage(tx: AppTx, id: string): Promise<Stage> {
  const [found] = await tx.select({ pipelineId: pipelineStages.pipelineId }).from(pipelineStages).where(eq(pipelineStages.id, id));
  if (!found) throw new NotFoundError("stage");
  await lockPipeline(tx, found.pipelineId, "stage");
  const [s] = await tx.select().from(pipelineStages).where(and(eq(pipelineStages.id, id), isNull(pipelineStages.archivedAt))).for("update");
  if (!s) throw new NotFoundError("stage");
  return s;
}

function assertNameFree(rows: Pipeline[], name: string, selfId?: string): void {
  if (rows.some((r) => r.id !== selfId && r.name.toLowerCase() === name.toLowerCase())) throw new ConflictError("pipeline_name_taken");
}

const hasActiveDeals = async (tx: AppTx, where: SQL): Promise<boolean> =>
  (await tx.select({ one: sql`1` }).from(deals).where(and(where, isNull(deals.archivedAt))).limit(1)).length > 0;

async function view(tx: AppTx, id: string): Promise<PipelineView> {
  const [p] = await tx.select({ id: pipelines.id, name: pipelines.name, isDefault: pipelines.isDefault }).from(pipelines).where(eq(pipelines.id, id));
  return { ...p!, stages: await loadStages(tx, id) };
}

const stageView = (s: Stage): StageView => ({ id: s.id, name: s.name, position: s.position, probabilityBps: s.probabilityBps, kind: s.kind });

/** One audit row and one crm.pipeline.changed event per successful write. */
function changed(fx: Fx, ctx: RequestContext, pipelineId: string, action: string, entry: Omit<AuditEntry, "action">): void {
  fx.audit({ action, ...entry });
  fx.emit(CRM_PIPELINE_CHANGED, { tenantId: ctx.tenantId, pipelineId, action: action.replace(/^pipeline\./, "") });
}

export const createPipeline = mapNameTaken(defineMutation({
  name: "crm.pipeline.create",
  permission: PERMISSION,
  input: z.object({ name: pipelineName, stages: z.array(stageInput).min(1).max(MAX_STAGES).optional() }),
  run: async ({ tx, ctx, input, ...fx }): Promise<PipelineView> => {
    const stages = input.stages ?? DEFAULT_PIPELINE.stages;
    for (const kind of ["open", "won", "lost"] as const) {
      if (!stages.some((s) => s.kind === kind)) throw invalid("stages", `a pipeline needs at least one ${kind} stage`);
    }
    const rows = await lockPipelines(tx, ctx);
    if (rows.length >= MAX_PIPELINES) throw invalid("name", `at most ${MAX_PIPELINES} active pipelines`);
    assertNameFree(rows, input.name);
    const position = Math.max(-1, ...rows.map((r) => r.position)) + 1;
    const [p] = await tx.insert(pipelines).values({ tenantId: ctx.tenantId, name: input.name, position }).returning({ id: pipelines.id });
    await tx.insert(pipelineStages).values(stages.map((s, i) => ({ tenantId: ctx.tenantId, pipelineId: p!.id, position: i, ...s })));
    const after = await view(tx, p!.id);
    changed(fx, ctx, p!.id, "pipeline.created", { entityType: "pipeline", entityId: p!.id, after });
    return after;
  },
}));

export const renamePipeline = mapNameTaken(defineMutation({
  name: "crm.pipeline.rename",
  permission: PERMISSION,
  input: z.object({ id: z.uuid(), name: pipelineName }),
  run: async ({ tx, ctx, input, ...fx }): Promise<PipelineView> => {
    const rows = await lockPipelines(tx, ctx);
    const before = find(rows, input.id);
    assertNameFree(rows, input.name, before.id);
    await tx.update(pipelines).set({ name: input.name, updatedAt: new Date() }).where(eq(pipelines.id, before.id));
    changed(fx, ctx, before.id, "pipeline.renamed", { entityType: "pipeline", entityId: before.id, before: { name: before.name }, after: { name: input.name } });
    return view(tx, before.id);
  },
}));

/** Clears and sets is_default in one transaction under the pipeline lock: the tenant never has zero or two defaults. */
export const setDefaultPipeline = defineMutation({
  name: "crm.pipeline.setDefault",
  permission: PERMISSION,
  input: idInput,
  run: async ({ tx, ctx, input, ...fx }): Promise<PipelineView> => {
    const target = find(await lockPipelines(tx, ctx), input.id);
    if (target.isDefault) return view(tx, target.id);
    // Two statements: a non-deferrable unique index is checked per row, so one UPDATE could collide mid-statement.
    await tx.update(pipelines).set({ isDefault: false, updatedAt: new Date() }).where(eq(pipelines.isDefault, true));
    await tx.update(pipelines).set({ isDefault: true, updatedAt: new Date() }).where(eq(pipelines.id, target.id));
    changed(fx, ctx, target.id, "pipeline.default_set", { entityType: "pipeline", entityId: target.id, after: { isDefault: true } });
    return view(tx, target.id);
  },
});

/** Archiving the default moves the default to the first remaining active pipeline by position. */
export const archivePipeline = defineMutation({
  name: "crm.pipeline.archive",
  permission: PERMISSION,
  input: idInput,
  run: async ({ tx, ctx, input, ...fx }): Promise<void> => {
    const rows = await lockPipelines(tx, ctx);
    const target = find(rows, input.id);
    if (rows.length === 1) throw new ConflictError("last_pipeline");
    // Waits for any in-flight deal write holding FOR SHARE on one of its stages (see lockStage).
    await tx.select({ id: pipelineStages.id }).from(pipelineStages).where(eq(pipelineStages.pipelineId, target.id)).orderBy(asc(pipelineStages.id)).for("update");
    if (await hasActiveDeals(tx, eq(deals.pipelineId, target.id))) throw new ConflictError("stage_has_deals");
    const next = target.isDefault ? rows.find((r) => r.id !== target.id)! : undefined;
    await tx.update(pipelines).set({ archivedAt: new Date(), isDefault: false, updatedAt: new Date() }).where(eq(pipelines.id, target.id));
    // Its stages go too: a deal write's "active stage" lookup must not find a stage of an archived pipeline.
    await tx
      .update(pipelineStages)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(pipelineStages.pipelineId, target.id), isNull(pipelineStages.archivedAt)));
    if (next) await tx.update(pipelines).set({ isDefault: true, updatedAt: new Date() }).where(eq(pipelines.id, next.id));
    changed(fx, ctx, target.id, "pipeline.archived", { entityType: "pipeline", entityId: target.id, before: target, after: { defaultMovedTo: next?.id ?? null } });
  },
});

export const addStage = defineMutation({
  name: "crm.stage.add",
  permission: PERMISSION,
  input: stageInput.extend({ pipelineId: z.uuid() }),
  run: async ({ tx, ctx, input, ...fx }): Promise<StageView> => {
    const { pipelineId, ...stage } = input;
    await lockPipeline(tx, pipelineId);
    const active = await loadStages(tx, pipelineId);
    if (active.length >= MAX_STAGES) throw invalid("pipelineId", `at most ${MAX_STAGES} active stages per pipeline`);
    const position = Math.max(-1, ...active.map((s) => s.position)) + 1;
    const [s] = await tx.insert(pipelineStages).values({ tenantId: ctx.tenantId, pipelineId, position, ...stage }).returning();
    changed(fx, ctx, pipelineId, "stage.added", { entityType: "pipeline_stage", entityId: s!.id, after: s });
    return stageView(s!);
  },
});

export const updateStage = defineMutation({
  name: "crm.stage.update",
  permission: PERMISSION,
  // strict: kind is immutable, so sending it is a validation error rather than silently ignored
  input: z
    .strictObject({ id: z.uuid(), name: stageInput.shape.name.optional(), probabilityBps: stageInput.shape.probabilityBps.optional() })
    .refine((v) => v.name !== undefined || v.probabilityBps !== undefined, { message: "name or probabilityBps is required", path: ["name"] }),
  run: async ({ tx, ctx, input, ...fx }): Promise<StageView> => {
    const before = await lockStage(tx, input.id);
    const [s] = await tx
      .update(pipelineStages)
      .set({ name: input.name ?? before.name, probabilityBps: input.probabilityBps ?? before.probabilityBps, updatedAt: new Date() })
      .where(eq(pipelineStages.id, before.id))
      .returning();
    changed(fx, ctx, before.pipelineId, "stage.updated", { entityType: "pipeline_stage", entityId: before.id, before, after: s });
    return stageView(s!);
  },
});

export const reorderStages = defineMutation({
  name: "crm.stage.reorder",
  permission: PERMISSION,
  input: z.object({ pipelineId: z.uuid(), ids: z.array(z.uuid()).min(1).max(MAX_STAGES) }),
  run: async ({ tx, ctx, input, ...fx }): Promise<StageView[]> => {
    await lockPipeline(tx, input.pipelineId);
    const before = await loadStages(tx, input.pipelineId);
    const current = new Set(before.map((s) => s.id));
    if (new Set(input.ids).size !== input.ids.length || input.ids.length !== current.size || !input.ids.every((id) => current.has(id))) {
      throw invalid("ids", "ids must list every active stage of the pipeline exactly once");
    }
    for (const [position, id] of input.ids.entries()) {
      await tx.update(pipelineStages).set({ position, updatedAt: new Date() }).where(eq(pipelineStages.id, id));
    }
    const after = await loadStages(tx, input.pipelineId);
    changed(fx, ctx, input.pipelineId, "stage.reordered", { entityType: "pipeline", entityId: input.pipelineId, before: before.map((s) => s.id), after: input.ids });
    return after;
  },
});

export const archiveStage = defineMutation({
  name: "crm.stage.archive",
  permission: PERMISSION,
  input: idInput,
  run: async ({ tx, ctx, input, ...fx }): Promise<void> => {
    const before = await lockStage(tx, input.id);
    if (await hasActiveDeals(tx, eq(deals.stageId, before.id))) throw new ConflictError("stage_has_deals");
    const sameKind = (await loadStages(tx, before.pipelineId)).filter((s) => s.kind === before.kind);
    if (sameKind.length === 1) throw new ConflictError(`last_${before.kind}_stage`);
    await tx.update(pipelineStages).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(pipelineStages.id, before.id));
    changed(fx, ctx, before.pipelineId, "stage.archived", { entityType: "pipeline_stage", entityId: before.id, before });
  },
});
