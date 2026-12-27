"use server";
import { archiveDeal, markDealLost, markDealWon, moveDealStage, restoreDeal, updateDeal } from "@orbit/module-crm/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

/** Only the fields the user changed; companyId / personId are present only when changed (null unlinks). */
export type DealFields = {
  name?: string;
  amount?: bigint;
  currency?: string;
  expectedCloseDate?: string;
  companyId?: string | null;
  personId?: string | null;
  customFields?: Record<string, unknown>;
};

export async function saveDealAction(shownOrg: unknown, id: string, fields: DealFields): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => byCustomField(updateDeal(ctx, { ...fields, id })))));
}

export async function moveStageAction(shownOrg: unknown, id: string, toStageId: string, expectedStageId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => moveDealStage(ctx, { id, toStageId, expectedStageId }))));
}

export async function markWonAction(shownOrg: unknown, id: string, expectedStageId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => markDealWon(ctx, { id, expectedStageId }))));
}

export async function markLostAction(shownOrg: unknown, id: string, expectedStageId: string, lostReason: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => markDealLost(ctx, { id, expectedStageId, lostReason }))));
}

export async function archiveDealAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveDeal(ctx, { id }))));
}

export async function restoreDealAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => restoreDeal(ctx, { id }))));
}
