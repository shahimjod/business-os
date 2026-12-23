"use server";
import { ConflictError, ValidationError } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { addStage, archivePipeline, archiveStage, createPipeline, reorderStages, setDefaultPipeline, updateStage } from "@orbit/module-crm/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import { stagePercentToBps } from "./helpers";

type StageKind = "open" | "won" | "lost";

/** The service's custom validation issues (limits, stale order) become a toast with `code`'s errors.* message. */
const toConflict = (code: string) => (e: unknown) => {
  if (e instanceof ValidationError && e.issues.some((i) => i.code === "custom")) throw new ConflictError(code);
  throw e;
};

export async function createPipelineAction(name: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => createPipeline(ctx, { name }).catch(toConflict("pipeline_limit"))));
}

export async function setDefaultPipelineAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => setDefaultPipeline(ctx, { id })));
}

export async function archivePipelineAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(
    await runAction(() =>
      archivePipeline(ctx, { id }).catch((e: unknown) => {
        // The service reuses the stage code; name the pipeline in the message instead.
        if (e instanceof ConflictError && e.message === "stage_has_deals") throw new ConflictError("pipeline_has_deals");
        throw e;
      }),
    ),
  );
}

/** Adds (no `id`) or updates a stage. `probability` is the percent as typed; stored as basis points. */
export async function saveStageAction(f: { id?: string; pipelineId: string; name: string; probability: string; kind: StageKind }): Promise<ActionResult> {
  const ctx = await getRequestContext();
  const probabilityBps = stagePercentToBps(String(f.probability));
  if (probabilityBps === null) return { ok: false, fieldErrors: { probabilityBps: t("pipelines.stage.probabilityInvalid") } };
  return done(
    await runAction(() =>
      f.id
        ? updateStage(ctx, { id: f.id, name: f.name, probabilityBps })
        : addStage(ctx, { pipelineId: f.pipelineId, name: f.name, probabilityBps, kind: f.kind }).catch(toConflict("stage_limit")),
    ),
  );
}

/** `ids` is the pipeline's full new stage order. */
export async function reorderStagesAction(pipelineId: string, ids: string[]): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => reorderStages(ctx, { pipelineId, ids }).catch(toConflict("conflict"))));
}

export async function archiveStageAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => archiveStage(ctx, { id })));
}
