"use server";
import { moveDealStage } from "@orbit/module-crm/service";
import { t } from "@orbit/core/i18n";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

export type MoveDealInput = { id: string; toStageId: string; expectedStageId: string; lostReason?: string };

export async function moveDealAction(input: MoveDealInput): Promise<ActionResult> {
  const ctx = await getRequestContext();
  const r = done(await runAction(() => moveDealStage(ctx, input)));
  // The board shows failures as a toast only; a field error here means the target stage was archived meanwhile.
  return r.ok || r.toast ? r : { ok: false, toast: t("errors.stage_changed") };
}
