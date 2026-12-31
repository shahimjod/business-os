"use server";
import { setFirstNumber, setupBooks, updateBooks } from "@orbit/module-finance/service";
import { done, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";
import { runBooksAction } from "./service-errors";

export async function setupBooksAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runBooksAction(() => setupBooks(ctx, input))));
}

export async function updateBooksAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runBooksAction(() => updateBooks(ctx, input))));
}

export async function setFirstNumberAction(shownOrg: unknown, input: unknown): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runBooksAction(() => setFirstNumber(ctx, input))));
}
