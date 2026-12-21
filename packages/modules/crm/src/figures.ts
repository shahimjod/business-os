import { sql } from "drizzle-orm";
import { companies, deals } from "@orbit/db";
import { can, defineQuery, type RequestContext } from "@orbit/core";
import { visible } from "@orbit/module-directory/service";
import { z } from "zod";

export type Figure = { now: number; weekAgo: number };

// Database clock on purpose: the app clock may drift from the stored timestamps.
// weekAgo: created by then, not archived by then, and not closed by then. A reopened deal has no closed_at history,
// and the current owner_id decides scope, so both counts are an approximation of the past.
const openDealsFigure = defineQuery({
  name: "crm.openDealsFigure",
  permission: "crm.deal.read",
  input: z.undefined(),
  run: async ({ tx, ctx, scope }): Promise<Figure> => {
    const [r] = await tx
      .select({
        now: sql<number>`count(*) filter (where ${deals.status} = 'open' and ${deals.archivedAt} is null)::int`,
        weekAgo: sql<number>`count(*) filter (where ${deals.createdAt} <= now() - interval '7 days'
          and (${deals.archivedAt} is null or ${deals.archivedAt} > now() - interval '7 days')
          and (${deals.closedAt} is null or ${deals.closedAt} > now() - interval '7 days'))::int`,
      })
      .from(deals)
      .where(visible(ctx, scope, deals.ownerId as unknown as typeof companies.ownerId)); // cast: see board.ts visibleDeals
    return r!;
  },
});

/** Home "Open deals"; null when the caller lacks crm.deal.read (defineQuery would throw). */
export async function getDealFigures(ctx: RequestContext): Promise<{ openDeals: Figure | null }> {
  return { openDeals: can(ctx.grants, "crm.deal.read") ? await openDealsFigure(ctx, undefined) : null };
}
