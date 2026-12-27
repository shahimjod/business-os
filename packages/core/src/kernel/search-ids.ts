import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { AppTx } from "../tenancy/with-tenant";

/** More matches than this: the caller's own query runs unaided, it finds a first page quickly in most cases. */
const MAX_IDS = 25_000;

/**
 * Narrows a list query to the records matching `pattern`; `ownerIds` as from scopeOwnerIds.
 * Keep the text match, scope and RLS in the query: this only makes it faster.
 */
export async function searchIdsFilter(
  tx: AppTx,
  fn: "search_people_ids" | "search_company_ids" | "search_deal_ids",
  idColumn: AnyPgColumn,
  pattern: string,
  ownerIds: string[] | null,
): Promise<SQL | undefined> {
  // sql.param: a bare array would become ($1, $2). The ids stay one text value both ways, so Node never parses them.
  const r = await tx.execute<{ ids: string | null }>(
    sql`select public.${sql.raw(fn)}(${pattern}, ${sql.param(ownerIds)}::text[], ${MAX_IDS})::text as ids`,
  );
  const ids = r.rows[0]!.ids;
  return ids === null ? undefined : sql`${idColumn} = any(${ids}::uuid[])`;
}
