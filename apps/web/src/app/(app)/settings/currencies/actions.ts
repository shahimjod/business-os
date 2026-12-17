"use server";
import { setCurrencyEnabled } from "@orbit/module-org/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

export async function setCurrencyEnabledAction(code: string, enabled: boolean): Promise<ActionResult> {
  const ctx = await getRequestContext();
  const r = await runAction(() => setCurrencyEnabled(ctx, { code, enabled }));
  return r.ok ? { ok: true, data: undefined } : r;
}
