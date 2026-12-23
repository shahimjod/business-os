import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { activities, user } from "@orbit/db";
import { can, defineMutation, type AppTx, type RequestContext } from "@orbit/core";
import { createNoteInput, idInput, updateNoteInput, type SubjectType } from "./activity-schemas";
import { CRM_NOTE_ARCHIVED, CRM_NOTE_CREATED, CRM_NOTE_UPDATED, type CrmActivityEvent } from "./events";
import { actor, assertActiveMember, covers, userName, visibleActivities } from "./internal";
import { assertSubject, lockActivity, type Activity, type SubjectRef } from "./subjects";

export type Note = {
  id: string;
  subjectType: SubjectType;
  subjectId: string;
  text: string;
  ownerId: string;
  ownerName: string | null;
  createdAt: Date;
  updatedAt: Date;
  canChange: boolean;
  canArchive: boolean;
};

/** Ids only (spec §8). */
export const activityEvent = (ctx: RequestContext, row: Activity): CrmActivityEvent => ({
  tenantId: ctx.tenantId,
  activityId: row.id,
  kind: row.kind,
  subjectType: row.subjectType,
  subjectId: row.subjectId,
});

/** canChange / canArchive: active, and the kind's update / archive scope covers the owner (directory canChange rule). */
export const toNote = (ctx: RequestContext, row: Activity, ownerName: string | null): Note => ({
  id: row.id,
  subjectType: row.subjectType,
  subjectId: row.subjectId,
  text: row.body.text ?? "",
  ownerId: row.ownerId,
  ownerName,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  canChange: !row.archivedAt && covers(ctx, can(ctx.grants, "crm.note.update"), row.ownerId),
  canArchive: !row.archivedAt && covers(ctx, can(ctx.grants, "crm.note.archive"), row.ownerId),
});

/**
 * Record Notes section: count of active notes in the caller's crm.note.read scope and the 5 newest; null without the grant.
 * The caller has already checked the subject is readable.
 */
export async function readRecordNotes(tx: AppTx, ctx: RequestContext, ref: SubjectRef): Promise<{ count: number; items: Note[] } | null> {
  const scope = can(ctx.grants, "crm.note.read");
  if (!scope) return null;
  const where = and(
    eq(activities.subjectType, ref.subjectType),
    eq(activities.subjectId, ref.subjectId),
    eq(activities.kind, "note"),
    isNull(activities.archivedAt),
    visibleActivities(ctx, scope),
  );
  const [total] = await tx.select({ n: count() }).from(activities).where(where);
  const rows = await tx
    .select({ row: activities, ownerName: user.name })
    .from(activities)
    .leftJoin(user, eq(user.id, activities.ownerId))
    .where(where)
    .orderBy(desc(activities.createdAt), desc(activities.id))
    .limit(5);
  return { count: total?.n ?? 0, items: rows.map((r) => toNote(ctx, r.row, r.ownerName)) };
}

/** The author owns the note; the subject must be readable (ValidationError on subjectId otherwise). */
export const createNote = defineMutation({
  name: "crm.note.create",
  permission: "crm.note.create",
  input: createNoteInput,
  run: async ({ tx, ctx, input, emit, audit }): Promise<Note> => {
    const ownerId = actor(ctx);
    await assertActiveMember(tx, ownerId); // membership before activities: removeMember's lock order
    await assertSubject(tx, ctx, input, "write");
    const [row] = await tx
      .insert(activities)
      .values({
        tenantId: ctx.tenantId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        kind: "note",
        body: { text: input.text },
        actorUserId: ownerId,
        ownerId,
      })
      .returning();
    audit({ action: "note.created", entityType: "note", entityId: row!.id, after: row });
    emit(CRM_NOTE_CREATED, activityEvent(ctx, row!));
    return toNote(ctx, row!, await userName(tx, ownerId));
  },
});

/** Same text returns the note unchanged: no audit, no event. */
export const updateNote = defineMutation({
  name: "crm.note.update",
  permission: "crm.note.update",
  input: updateNoteInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<Note> => {
    const { row: before } = await lockActivity(tx, ctx, scope, "note", input.id);
    if (before.body.text === input.text) return toNote(ctx, before, await userName(tx, before.ownerId));
    const [after] = await tx
      .update(activities)
      .set({ body: { text: input.text }, updatedAt: sql`now()` })
      .where(eq(activities.id, before.id))
      .returning();
    audit({ action: "note.updated", entityType: "note", entityId: before.id, before, after });
    emit(CRM_NOTE_UPDATED, activityEvent(ctx, after!));
    return toNote(ctx, after!, await userName(tx, after!.ownerId));
  },
});

export const archiveNote = defineMutation({
  name: "crm.note.archive",
  permission: "crm.note.archive",
  input: idInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<void> => {
    const { row: before } = await lockActivity(tx, ctx, scope, "note", input.id);
    const [after] = await tx
      .update(activities)
      .set({ archivedAt: sql`now()`, updatedAt: sql`now()` })
      .where(eq(activities.id, before.id))
      .returning();
    audit({ action: "note.archived", entityType: "note", entityId: before.id, before, after });
    emit(CRM_NOTE_ARCHIVED, activityEvent(ctx, after!));
  },
});
