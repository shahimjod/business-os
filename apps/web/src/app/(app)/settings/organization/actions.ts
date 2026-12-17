"use server";
import { updateOrganization } from "@orbit/module-org/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

export type OrganizationInput = { name: string; baseCurrency: string; timeZone: string; fiscalYearStartMonth: number };

export async function updateOrganizationAction(f: OrganizationInput): Promise<ActionResult> {
  const ctx = await getRequestContext();
  const r = await runAction(() =>
    updateOrganization(ctx, { name: f.name, baseCurrency: f.baseCurrency, timeZone: f.timeZone, fiscalYearStartMonth: f.fiscalYearStartMonth }),
  );
  return r.ok ? { ok: true, data: undefined } : r;
}
