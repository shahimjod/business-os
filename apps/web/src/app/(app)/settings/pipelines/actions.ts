"use server";
import { ConflictError } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { addStage, archivePipeline, archiveStage, createPipeline, reorderStages, setDefaultPipeline, updateStage } from "@orbit/module-crm/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";
import { stagePercentToBps } from "./helpers";
import { serviceConflict } from "./service-errors";

type StageKind = "open" | "won" | "lost";

/** Rethrows the service error, relabelling known limit / stale-order issues as a conflict toast. */
const rethrow = (e: unknown): never => {
  throw serviceConflict(e);
};

export async function createPipelineAction(shownOrg: unknown, name: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => createPipeline(ctx, { name }).catch(rethrow))));
}

export async function setDefaultPipelineAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => setDefaultPipeline(ctx, { id }))));
}

export async function archivePipelineAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => {
    return done(
      await runAction(() =>
        archivePipeline(ctx, { id }).catch((e: unknown) => {
          // The service reuses the stage code; name the pipeline in the message instead.
          if (e instanceof ConflictError && e.message === "stage_has_deals") throw new ConflictError("pipeline_has_deals");
          throw e;
        }),
      ),
    );
  });
}

/** Adds (no `id`) or updates a stage. `probability` is the percent as typed; stored as basis points. */
export async function saveStageAction(shownOrg: unknown, f: { id?: string; pipelineId: string; name: string; probability: string; kind: StageKind }): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => {
    const probabilityBps = stagePercentToBps(String(f.probability));
    if (probabilityBps === null) return { ok: false, fieldErrors: { probabilityBps: t("pipelines.stage.probabilityInvalid") } };
    return done(
      await runAction(() =>
        f.id
          ? updateStage(ctx, { id: f.id, name: f.name, probabilityBps })
          : addStage(ctx, { pipelineId: f.pipelineId, name: f.name, probabilityBps, kind: f.kind }).catch(rethrow),
      ),
    );
  });
}

/** `ids` is the pipeline's full new stage order. */
export async function reorderStagesAction(shownOrg: unknown, pipelineId: string, ids: string[]): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => reorderStages(ctx, { pipelineId, ids }).catch(rethrow))));
}

export async function archiveStageAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveStage(ctx, { id }))));
}
