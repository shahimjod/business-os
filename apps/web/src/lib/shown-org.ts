import type { RequestContext } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import type { ActionResult } from "./action-result";
import { getRequestContext } from "./request-context";

type Refused = Extract<ActionResult, { ok: false }>;

/**
 * Runs a write only when the page shows the active organization: the session decides where it lands, and that can have changed.
 * A record id is no protection: after a navigation the page can hold records of the active organization under the old header.
 * `shownOrg` is the organization in the header (`useOrgAction`): client input, only ever compared, never used as the tenant.
 */
export async function inShownOrg<R>(shownOrg: unknown, run: (ctx: RequestContext) => Promise<R>): Promise<R | Refused> {
  const ctx = await getRequestContext();
  if (shownOrg !== ctx.tenantId) return { ok: false, orgSwitched: true, toast: t("errors.orgSwitched") };
  return run(ctx);
}
