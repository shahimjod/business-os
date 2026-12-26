import { and, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { companies, people } from "@orbit/db";
import { can, scopeFilter, type AppTx, type RequestContext, type Scope } from "@orbit/core";

/** Row filter for a grant scope; a context without a user matches nothing below scope "all". */
export const visible = (ctx: RequestContext, scope: Scope, ownerColumn: AnyPgColumn): SQL | undefined =>
  scope === "all" ? undefined : ctx.userId ? scopeFilter({ userId: ctx.userId, teamUserIds: ctx.teamUserIds }, scope, ownerColumn) : sql`false`;

/** Names of the companies among ids the caller may read (RLS + company read scope), in the caller's transaction. */
export async function readableCompanyNames(tx: AppTx, ctx: RequestContext, ids: string[]): Promise<Map<string, string>> {
  const scope = can(ctx.grants, "directory.company.read");
  if (!scope || !ids.length) return new Map();
  const rows = await tx
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(inArray(companies.id, [...new Set(ids)]), visible(ctx, scope, companies.ownerId)));
  return new Map(rows.map((c) => [c.id, c.name]));
}

/** Display names ("first last") of the people among ids the caller may read (RLS + person read scope). */
export async function readablePersonNames(tx: AppTx, ctx: RequestContext, ids: string[]): Promise<Map<string, string>> {
  const scope = can(ctx.grants, "directory.person.read");
  if (!scope || !ids.length) return new Map();
  const rows = await tx
    .select({ id: people.id, name: sql<string>`trim(${people.firstName} || ' ' || coalesce(${people.lastName}, ''))` })
    .from(people)
    .where(and(inArray(people.id, [...new Set(ids)]), visible(ctx, scope, people.ownerId)));
  return new Map(rows.map((p) => [p.id, p.name]));
}
