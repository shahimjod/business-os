"use server";
import { updateOrganization } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

export type OrganizationInput = { name: string; baseCurrency: string; timeZone: string; fiscalYearStartMonth: number };

export async function updateOrganizationAction(shownOrg: unknown, f: OrganizationInput): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) =>
    done(await runAction(() =>
      updateOrganization(ctx, { name: f.name, baseCurrency: f.baseCurrency, timeZone: f.timeZone, fiscalYearStartMonth: f.fiscalYearStartMonth }),
    )),
  );
}
