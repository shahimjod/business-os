import { eq } from "drizzle-orm";
import { tenants } from "@orbit/db";
import { readAuditFeed, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { getCrmDashboard } from "@orbit/module-crm/service";
import { memberNameMap, type MemberOption } from "../components/directory/members";
import { currenciesOf, type HomeDeals } from "../components/home/home-data";

/** The organization shown (RLS-scoped). */
export async function getHomeOrg(ctx: RequestContext) {
  const [org] = await withTenant(ctx.tenantId, (tx) =>
    tx.select({ trialEndsAt: tenants.trialEndsAt, status: tenants.status, baseCurrency: tenants.baseCurrency }).from(tenants).where(eq(tenants.id, ctx.tenantId)),
  );
  return org!;
}

/** Newest first; only the own actions without org.audit.values (`readAuditFeed`). A cursor that was changed by hand shows the first page. */
export async function getActivity(ctx: RequestContext, input: { limit: number; cursor?: string | undefined }) {
  try {
    return await withTenant(ctx.tenantId, (tx) => readAuditFeed(tx, ctx, input));
  } catch (e) {
    if (input.cursor && e instanceof ValidationError) return getActivity(ctx, { limit: input.limit });
    throw e;
  }
}

/**
 * Cards and charts of Home from one CRM dashboard read of the default pipeline: same rights and scope as the CRM Overview.
 * ForbiddenError without crm.deal.read.
 */
export async function getHomeDeals(ctx: RequestContext, baseCurrency: string, members: MemberOption[]): Promise<{ pipeline: string; deals: HomeDeals }> {
  const d = await getCrmDashboard(ctx, {});
  const names = memberNameMap(members);
  const stages = d.byStage.filter((s) => s.kind === "open").map(({ stageId, name, count, totals }) => ({ id: stageId, name, count, totals }));
  return {
    pipeline: d.pipeline.name,
    deals: {
      months: d.wonLost,
      stages,
      owners: d.byOwner.map((o) => ({ id: o.ownerId, name: names.get(o.ownerId) ?? t("crm.dashboard.unknownOwner"), count: o.count })),
      currencies: currenciesOf(baseCurrency, [...stages.map((s) => s.totals), ...d.wonLost.map((m) => m.wonTotals)]),
    },
  };
}
