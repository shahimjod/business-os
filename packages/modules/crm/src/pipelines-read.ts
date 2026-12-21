import { and, asc, eq, isNull } from "drizzle-orm";
import { pipelines, pipelineStages } from "@orbit/db";
import { defineQuery, type AppTx } from "@orbit/core";
import { z } from "zod";
import { ensureDefaultPipeline } from "./internal";

export type StageKind = "open" | "won" | "lost";
export type StageView = { id: string; name: string; position: number; probabilityBps: number; kind: StageKind };
export type PipelineView = { id: string; name: string; isDefault: boolean; stages: StageView[] };

const stageColumns = {
  id: pipelineStages.id,
  name: pipelineStages.name,
  position: pipelineStages.position,
  probabilityBps: pipelineStages.probabilityBps,
  kind: pipelineStages.kind,
};

/** Active stages of one pipeline, by position then id. */
export async function loadStages(tx: AppTx, pipelineId: string): Promise<StageView[]> {
  return tx
    .select(stageColumns)
    .from(pipelineStages)
    .where(and(eq(pipelineStages.pipelineId, pipelineId), isNull(pipelineStages.archivedAt)))
    .orderBy(asc(pipelineStages.position), asc(pipelineStages.id));
}

/** Pipelines (active unless includeArchived) with their active stages. Seeds the default pipeline on first use. */
export const listPipelines = defineQuery({
  name: "crm.pipeline.list",
  permission: "crm.deal.read",
  input: z.object({ includeArchived: z.boolean().optional() }),
  run: async ({ tx, ctx, input }) => {
    await ensureDefaultPipeline(tx, ctx);
    const rows = await tx
      .select({ id: pipelines.id, name: pipelines.name, isDefault: pipelines.isDefault })
      .from(pipelines)
      .where(input.includeArchived ? undefined : isNull(pipelines.archivedAt))
      .orderBy(asc(pipelines.position), asc(pipelines.id));
    // shortcut: one stage query per pipeline; tenants have a handful. Batch if pipelines grow past ~20.
    const out: PipelineView[] = [];
    for (const p of rows) out.push({ ...p, stages: await loadStages(tx, p.id) });
    return out;
  },
});
