"use server";
import { setCurrencyEnabled } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

export async function setCurrencyEnabledAction(shownOrg: unknown, code: string, enabled: boolean): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => setCurrencyEnabled(ctx, { code, enabled }))));
}
