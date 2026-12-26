"use server";
import { archiveDeal, markDealLost, markDealWon, moveDealStage, restoreDeal, updateDeal } from "@orbit/module-crm/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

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

export async function saveDealAction(id: string, fields: DealFields): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => byCustomField(updateDeal(ctx, { ...fields, id }))));
}

export async function moveStageAction(id: string, toStageId: string, expectedStageId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => moveDealStage(ctx, { id, toStageId, expectedStageId })));
}

export async function markWonAction(id: string, expectedStageId: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => markDealWon(ctx, { id, expectedStageId })));
}

export async function markLostAction(id: string, expectedStageId: string, lostReason: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => markDealLost(ctx, { id, expectedStageId, lostReason })));
}

export async function archiveDealAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => archiveDeal(ctx, { id })));
}

export async function restoreDealAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => restoreDeal(ctx, { id })));
}
