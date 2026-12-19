import { eq, sql } from "drizzle-orm";
import { memberships } from "@orbit/db";
import { can, defineQuery, type RequestContext } from "@orbit/core";
import { z } from "zod";

export type Figure = { now: number; weekAgo: number };

const activeMembers = defineQuery({
  name: "org.member.figure",
  permission: "org.member.read",
  input: z.undefined(),
  run: async ({ tx }): Promise<Figure> => {
    // shortcut: no removed_at on memberships, so weekAgo misses members removed this week; add removed_at when member history matters.
    const [r] = await tx
      .select({ now: sql<number>`count(*)::int`, weekAgo: sql<number>`count(*) filter (where ${memberships.createdAt} <= now() - interval '7 days')::int` })
      .from(memberships)
      .where(eq(memberships.status, "active"));
    return r!;
  },
});

/** Active member count; null when the caller lacks org.member.read (defineQuery would throw). */
export const getMemberFigures = async (ctx: RequestContext): Promise<Figure | null> =>
  can(ctx.grants, "org.member.read") ? activeMembers(ctx, undefined) : null;
