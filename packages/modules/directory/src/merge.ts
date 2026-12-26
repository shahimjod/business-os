import { and, asc, count, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { companies, people } from "@orbit/db";
import { defineQuery, type AppTx, type RequestContext, type Scope } from "@orbit/core";
import { z } from "zod";
import { readableCompanyNames, visible } from "./read";

const GROUPS_MAX = 50;
const RECORDS_PER_GROUP = 20;

/** `count` may be more than the records shown (at most 20, oldest first). */
export type DuplicateGroup<T> = { match: "domain" | "email" | "name"; count: number; records: T[] };

/**
 * Active records in the caller's scope that share `strong` or, weaker, the name; at most 50 groups, strong ones first.
 * A name group whose records all share one strong value is the strong group again, so it is left out.
 */
async function duplicateIds(tx: AppTx, ctx: RequestContext, scope: Scope, table: typeof companies | typeof people, strong: AnyPgColumn) {
  const t = table as typeof companies; // same shared columns; see lifecycle()
  const groups = (key: AnyPgColumn, limit: number, having?: SQL) =>
    tx
      .select({ count: count(), ids: sql<string[]>`(array_agg(${t.id} order by ${t.createdAt}, ${t.id}))[1:${sql.raw(String(RECORDS_PER_GROUP))}]` })
      .from(t)
      .where(and(isNull(t.archivedAt), isNotNull(key), visible(ctx, scope, t.ownerId)))
      .groupBy(key)
      .having(and(sql`count(*) > 1`, having))
      .orderBy(asc(key))
      .limit(limit);
  const byStrong = await groups(strong, GROUPS_MAX + 1);
  const byName = await groups(t.nameKey, GROUPS_MAX + 1 - byStrong.length, sql`not (count(distinct ${strong}) = 1 and count(${strong}) = count(*))`);
  const all = [...byStrong.map((g) => ({ ...g, strong: true })), ...byName.map((g) => ({ ...g, strong: false }))];
  return { groups: all.slice(0, GROUPS_MAX), truncated: all.length > GROUPS_MAX };
}

/** The ids of each group replaced by their rows. */
const withRecords = <T extends { id: string }>(
  found: Awaited<ReturnType<typeof duplicateIds>>,
  strongMatch: "domain" | "email",
  rows: T[],
): { groups: DuplicateGroup<T>[]; truncated: boolean } => {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    groups: found.groups.map((g) => ({ match: g.strong ? strongMatch : "name", count: g.count, records: g.ids.flatMap((id) => byId.get(id) ?? []) })),
    truncated: found.truncated,
  };
};

export const findDuplicateCompanies = defineQuery({
  name: "directory.findDuplicateCompanies",
  permission: "directory.company.read",
  input: z.strictObject({}),
  run: async ({ tx, ctx, scope }) => {
    const found = await duplicateIds(tx, ctx, scope, companies, companies.domain);
    const rows = await tx
      .select({ id: companies.id, name: companies.name, domain: companies.domain, ownerId: companies.ownerId, createdAt: companies.createdAt })
      .from(companies)
      .where(inArray(companies.id, found.groups.flatMap((g) => g.ids)));
    return withRecords(found, "domain", rows);
  },
});

export const findDuplicatePeople = defineQuery({
  name: "directory.findDuplicatePeople",
  permission: "directory.person.read",
  input: z.strictObject({}),
  run: async ({ tx, ctx, scope }) => {
    const found = await duplicateIds(tx, ctx, scope, people, people.email);
    const rows = await tx
      .select({
        id: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        email: people.email,
        companyId: people.companyId,
        ownerId: people.ownerId,
        createdAt: people.createdAt,
      })
      .from(people)
      .where(inArray(people.id, found.groups.flatMap((g) => g.ids)));
    const names = await readableCompanyNames(tx, ctx, rows.flatMap((p) => (p.companyId ? [p.companyId] : [])));
    return withRecords(found, "email", rows.map(({ companyId, ...p }) => ({ ...p, companyName: (companyId && names.get(companyId)) || null })));
  },
});
