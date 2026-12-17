import { eq, inArray, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Scope } from "./permissions";

export function scopeFilter(
  ctx: { userId: string; teamUserIds: string[] },
  scope: Scope,
  ownerColumn: AnyPgColumn,
): SQL | undefined {
  if (scope === "all") return undefined;
  const ids = scope === "team" ? [...new Set([ctx.userId, ...ctx.teamUserIds])] : [ctx.userId];
  return ids.length === 1 ? eq(ownerColumn, ctx.userId) : inArray(ownerColumn, ids);
}
