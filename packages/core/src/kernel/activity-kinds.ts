import { and, eq, or, sql, type SQL } from "drizzle-orm";
import { activities } from "@orbit/db";
import { can } from "../rbac/can";
import { scopeFilter } from "../rbac/scope";
import type { RequestContext } from "./context";

/** Read permission per activity kind. In core like the crm.* permissions (A4), so Directory timelines apply it without importing CRM. */
export const ACTIVITY_READ = { note: "crm.note.read", task: "crm.task.read" } as const;
export type ActivityKind = keyof typeof ACTIVITY_READ;

/**
 * `activities` rows the caller may read by kind and owner: a kind without a read grant is excluded, `all` keeps every row of it,
 * `own`/`team` keep rows whose owner_id the scope covers; a context without a user matches nothing below `all`.
 * Subject readability is the caller's job. Never undefined: no readable kind is `false`.
 */
export function activityReadFilter(ctx: RequestContext): SQL {
  const parts = (Object.keys(ACTIVITY_READ) as ActivityKind[]).flatMap((kind) => {
    const scope = can(ctx.grants, ACTIVITY_READ[kind]);
    if (!scope) return [];
    if (scope === "all") return [eq(activities.kind, kind)];
    if (!ctx.userId) return [];
    return [and(eq(activities.kind, kind), scopeFilter({ userId: ctx.userId, teamUserIds: ctx.teamUserIds }, scope, activities.ownerId))!];
  });
  return or(...parts) ?? sql`false`;
}
