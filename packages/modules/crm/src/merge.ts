import { and, eq, sql } from "drizzle-orm";
import { activities, deals } from "@orbit/db";
import { can, defineMutation, ForbiddenError, type AppTx, type AuditEntry, type RequestContext } from "@orbit/core";
import { idAmong, mergeRecords, undoMergeRecords, type MergeKind } from "@orbit/module-directory/service";
import { z } from "zod";
import { actor, lockActiveMember } from "./internal";

/** Everything a merge writes. Linked records of every owner move, so each needs scope all: today Owner and Admin. */
const permissions = (kind: MergeKind) => [
  `directory.${kind}.update`,
  `directory.${kind}.archive`,
  "directory.person.update",
  "crm.deal.update",
  "crm.note.update",
  "crm.task.update",
];
const missing = (ctx: RequestContext, kind: MergeKind) => permissions(kind).find((p) => can(ctx.grants, p) !== "all");

/** May merge and undo merges of this kind (whether to show the action; the mutations check it again). */
export const canMerge = (ctx: RequestContext, kind: MergeKind): boolean => !missing(ctx, kind);

/** Before any read of a record, so a refused caller learns nothing about the ids. Then the membership lock: before all record locks. */
async function assertMayMerge(tx: AppTx, ctx: RequestContext, kind: MergeKind): Promise<void> {
  const p = missing(ctx, kind);
  if (p) throw new ForbiddenError(`${p} with scope all`);
  if (!(await lockActiveMember(tx, actor(ctx)))) throw new ForbiddenError("crm: an active member is required");
}

// Lower case: Postgres returns ids that way, and one id in two spellings is still one record.
const recordId = z.uuid().toLowerCase();
const pairInput = z.strictObject({ keptId: recordId, mergedId: recordId });
const mergeInput = pairInput.refine((v) => v.keptId !== v.mergedId, { path: ["mergedId"], message: "must differ from the kept record" });
export type MergeInput = z.input<typeof mergeInput>;
const undoInput = pairInput.extend({ kind: z.enum(["company", "person"]) });
export type UndoMergeInput = z.input<typeof undoInput>;

type AuditMany = (entries: AuditEntry[]) => void;

/**
 * Deals, then notes and tasks, from one record to another (undo: only those the merge moved); archived ones too, owners unchanged.
 * Rows are locked in id order first.
 */
async function moveLinked(tx: AppTx, auditMany: AuditMany, kind: MergeKind, fromId: string, toId: string, only?: { deals: string[]; activities: string[] }) {
  const key = kind === "company" ? "companyId" : "personId";
  const ofDeal = and(eq(deals[key], fromId), only && idAmong(deals.id, only.deals));
  await tx.select({ id: deals.id }).from(deals).where(ofDeal).orderBy(deals.id).for("no key update");
  const movedDeals = await tx.update(deals).set({ [key]: toId, updatedAt: sql`now()` }).where(ofDeal).returning({ id: deals.id });
  auditMany(movedDeals.map((r) => ({ action: "deal.updated", entityType: "deal", entityId: r.id, before: { [key]: fromId }, after: { [key]: toId } })));

  const ofActivity = and(eq(activities.subjectType, kind), eq(activities.subjectId, fromId), only && idAmong(activities.id, only.activities));
  await tx.select({ id: activities.id }).from(activities).where(ofActivity).orderBy(activities.id).for("no key update");
  const movedActivities = await tx
    .update(activities)
    .set({ subjectId: toId, updatedAt: sql`now()` })
    .where(ofActivity)
    .returning({ id: activities.id, kind: activities.kind });
  auditMany(movedActivities.map((r) => ({ action: `${r.kind}.updated`, entityType: r.kind, entityId: r.id, before: { subjectId: fromId }, after: { subjectId: toId } })));
  return { deals: movedDeals.map((r) => r.id), activities: movedActivities.map((r) => r.id) };
}

/** How many linked records moved; activities are notes and tasks. */
export type MovedCounts = { people: number; deals: number; activities: number };
const counts = (m: Record<keyof MovedCounts, string[]>): MovedCounts => ({ people: m.people.length, deals: m.deals.length, activities: m.activities.length });

/** `filled`: the kept record's fields that got a value; custom fields as `customFields.<key>`. */
export type MergeResult = { keptId: string; mergedId: string; filled: string[]; moved: MovedCounts };
/** `reverted`: the filled fields that were emptied again; one that was edited after the merge keeps its value. */
export type UndoMergeResult = { keptId: string; mergedId: string; reverted: string[]; moved: MovedCounts };

const merge = (kind: MergeKind) =>
  defineMutation({
    name: `crm.merge.${kind}`,
    permission: `directory.${kind}.update`,
    input: mergeInput,
    run: async ({ tx, ctx, input, ...fx }): Promise<MergeResult> => {
      await assertMayMerge(tx, ctx, kind);
      const { filled, moved } = await mergeRecords(tx, ctx, fx, kind, input, () => moveLinked(tx, fx.auditMany, kind, input.mergedId, input.keptId));
      return { ...input, filled, moved: counts(moved) };
    },
  });

/** Moves everything linked to the merged record to the kept one, fills the kept record's empty fields and archives the merged record. */
export const mergeCompanies = merge("company");
export const mergePeople = merge("person");

/** Undoes the current merge of exactly this pair: ConflictError("not_merged") when there is none (any more). No time limit. */
export const undoMerge = defineMutation({
  name: "crm.merge.undo",
  permission: "crm.deal.update",
  input: undoInput,
  run: async ({ tx, ctx, input, ...fx }): Promise<UndoMergeResult> => {
    const { kind, ...pair } = input;
    await assertMayMerge(tx, ctx, kind);
    const { reverted, moved } = await undoMergeRecords(tx, ctx, fx, kind, pair, (was) => moveLinked(tx, fx.auditMany, kind, pair.keptId, pair.mergedId, was));
    return { ...pair, reverted, moved: counts(moved) };
  },
});
