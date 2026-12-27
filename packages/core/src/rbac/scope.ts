import { eq, inArray, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Scope } from "./permissions";

/** Owner ids a read scope covers; null means every owner, [] means none. */
export const scopeOwnerIds = (ctx: { userId: string | null; teamUserIds: string[] }, scope: Scope): string[] | null =>
  scope === "all" ? null : !ctx.userId ? [] : scope === "team" ? [...new Set([ctx.userId, ...ctx.teamUserIds])] : [ctx.userId];

export function scopeFilter(
  ctx: { userId: string; teamUserIds: string[] },
  scope: Scope,
  ownerColumn: AnyPgColumn,
): SQL | undefined {
  const ids = scopeOwnerIds(ctx, scope);
  if (!ids) return undefined;
  return ids.length === 1 ? eq(ownerColumn, ctx.userId) : inArray(ownerColumn, ids);
}
