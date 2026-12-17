"use server";
import { setCurrencyEnabled } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

export async function setCurrencyEnabledAction(code: string, enabled: boolean): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => setCurrencyEnabled(ctx, { code, enabled })));
}
