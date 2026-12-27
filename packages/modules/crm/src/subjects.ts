import { and, eq, inArray } from "drizzle-orm";
import { activities, deals } from "@orbit/db";
import { can, ConflictError, NotFoundError, type AppTx, type RequestContext, type Scope } from "@orbit/core";
import { lockLinkable, readableCompanyNames, readablePersonNames } from "@orbit/module-directory/service";
import type { z } from "zod";
import type { subjectRef } from "./activity-schemas";
import { invalid, visibleActivities, visibleDeals } from "./internal";

export type SubjectRef = z.infer<typeof subjectRef>;
export type Activity = typeof activities.$inferSelect;

const key = (type: string, id: string) => `${type}:${id}`;

/** Names of readable subjects among refs, keyed `${type}:${id}`: companies/people via Directory (A2), deals via visibleDeals. */
export async function subjectNames(tx: AppTx, ctx: RequestContext, refs: SubjectRef[]): Promise<Map<string, string>> {
  const ids = (type: SubjectRef["subjectType"]) => [...new Set(refs.filter((r) => r.subjectType === type).map((r) => r.subjectId))];
  const out = new Map<string, string>();
  for (const [id, name] of await readableCompanyNames(tx, ctx, ids("company"))) out.set(key("company", id), name);
  for (const [id, name] of await readablePersonNames(tx, ctx, ids("person"))) out.set(key("person", id), name);
  const dealIds = ids("deal");
  const dealScope = can(ctx.grants, "crm.deal.read");
  if (dealScope && dealIds.length) {
    const rows = await tx
      .select({ id: deals.id, name: deals.name })
      .from(deals)
      .where(and(inArray(deals.id, dealIds), visibleDeals(ctx, dealScope)));
    for (const d of rows) out.set(key("deal", d.id), d.name);
  }
  return out;
}

/**
 * "write": ValidationError on subjectId ("unknown record"), also for a company or person that was merged into another one; locks the
 * subject against a merge, since activities have no foreign key on it. "read": NotFoundError(subjectType). Returns the name.
 */
export async function assertSubject(tx: AppTx, ctx: RequestContext, ref: SubjectRef, mode: "read" | "write"): Promise<string> {
  const { subjectType: type, subjectId: id } = ref;
  if (mode === "write" && type !== "deal" && !(await lockLinkable(tx, type, [id])).has(id)) throw invalid("subjectId", "unknown record");
  const name = (await subjectNames(tx, ctx, [ref])).get(key(type, id));
  if (name !== undefined) return name;
  throw mode === "write" ? invalid("subjectId", "unknown record") : new NotFoundError(type);
}

/**
 * Load for write: the activity of this kind under the caller's scope, locked FOR UPDATE; out of scope looks the same as missing.
 * Then its subject must still be readable (else the same NotFoundError(kind)), and the row active. Returns the row and the subject name.
 * Locks only the activity row; subject reads take no lock (removeMember locks subjects, then activities).
 */
export async function lockActivity(
  tx: AppTx,
  ctx: RequestContext,
  scope: Scope,
  kind: "note" | "task",
  id: string,
): Promise<{ row: Activity; subjectName: string }> {
  const [row] = await tx
    .select()
    .from(activities)
    .where(and(eq(activities.id, id), eq(activities.kind, kind), visibleActivities(ctx, scope)))
    .for("update");
  if (!row) throw new NotFoundError(kind);
  // An unreadable subject looks the same as a missing activity: the subject type is not revealed.
  const subjectName = (await subjectNames(tx, ctx, [row])).get(key(row.subjectType, row.subjectId));
  if (subjectName === undefined) throw new NotFoundError(kind);
  if (row.archivedAt) throw new ConflictError("activity_archived");
  return { row, subjectName };
}
