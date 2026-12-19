import { sql, type SQL } from "drizzle-orm";
import { companies, people } from "@orbit/db";
import { can, defineQuery, scopeFilter, type RequestContext, type Scope } from "@orbit/core";
import { z } from "zod";

export type Figure = { now: number; weekAgo: number };

const visible = (ctx: RequestContext, scope: Scope, ownerColumn: typeof companies.ownerId | typeof people.ownerId): SQL | undefined =>
  scope === "all" ? undefined : ctx.userId ? scopeFilter({ userId: ctx.userId, teamUserIds: ctx.teamUserIds }, scope, ownerColumn) : sql`false`;

// Database clock on purpose: the app clock may drift from the stored timestamps.
const weekAgoCount = (t: typeof companies | typeof people) =>
  sql<number>`count(*) filter (where ${t.createdAt} <= now() - interval '7 days' and (${t.archivedAt} is null or ${t.archivedAt} > now() - interval '7 days'))::int`;

const companyFigure = defineQuery({
  name: "directory.companyFigure",
  permission: "directory.company.read",
  input: z.undefined(),
  run: async ({ tx, ctx, scope }): Promise<Figure> => {
    const [r] = await tx
      .select({ now: sql<number>`count(*) filter (where ${companies.archivedAt} is null)::int`, weekAgo: weekAgoCount(companies) })
      .from(companies)
      .where(visible(ctx, scope, companies.ownerId));
    return r!;
  },
});

const personFigure = defineQuery({
  name: "directory.personFigure",
  permission: "directory.person.read",
  input: z.undefined(),
  run: async ({ tx, ctx, scope }): Promise<Figure> => {
    const [r] = await tx
      .select({ now: sql<number>`count(*) filter (where ${people.archivedAt} is null)::int`, weekAgo: weekAgoCount(people) })
      .from(people)
      .where(visible(ctx, scope, people.ownerId));
    return r!;
  },
});

/** Home counts; a figure is null when the caller lacks its read permission (defineQuery would throw). */
export async function getDirectoryFigures(ctx: RequestContext): Promise<{ companies: Figure | null; people: Figure | null }> {
  return {
    companies: can(ctx.grants, "directory.company.read") ? await companyFigure(ctx, undefined) : null,
    people: can(ctx.grants, "directory.person.read") ? await personFigure(ctx, undefined) : null,
  };
}
