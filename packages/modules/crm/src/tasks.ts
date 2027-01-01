import { and, asc, count, eq, exists, ilike, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { activities, companies, deals, people, user } from "@orbit/db";
import { can, defineMutation, defineQuery, ForbiddenError, likePattern, ValidationError, withTenant, type AppTx, type RequestContext, type Scope } from "@orbit/core";
import { hasRealYear } from "@orbit/core/contact";
import { visible } from "@orbit/module-directory/service";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  createTaskInput,
  idInput,
  listTasksInput,
  setTaskDoneInput,
  subjectRef,
  taskCalendarInput,
  updateTaskInput,
  type SubjectType,
} from "./activity-schemas";
import { CRM_TASK_ARCHIVED, CRM_TASK_COMPLETED, CRM_TASK_CREATED, CRM_TASK_REOPENED, CRM_TASK_UPDATED } from "./events";
import { actor, assertActiveMember, covers, invalid, ownerRuleViolation, tenantToday, userName, visibleActivities, visibleDeals } from "./internal";
import { activityEvent, readRecordNotes, type Note } from "./notes";
import { assertSubject, lockActivity, subjectNames, type Activity, type SubjectRef } from "./subjects";

export type Task = {
  id: string;
  subjectType: SubjectType;
  subjectId: string;
  subjectName: string;
  title: string;
  text: string | null;
  dueDate: string;
  completedAt: Date | null;
  ownerId: string;
  ownerName: string | null;
  createdAt: Date;
  overdue: boolean;
  canChange: boolean;
  canArchive: boolean;
};

/** `today` is the tenant's date (tenantToday). canChange / canArchive: active, and the kind's scope covers the assignee. */
const toTask = (ctx: RequestContext, row: Activity, ownerName: string | null, subjectName: string, today: string): Task => ({
  id: row.id,
  subjectType: row.subjectType,
  subjectId: row.subjectId,
  subjectName,
  title: row.title!,
  text: row.body.text || null,
  dueDate: row.dueDate!,
  completedAt: row.completedAt,
  ownerId: row.ownerId,
  ownerName,
  createdAt: row.createdAt,
  overdue: row.completedAt === null && row.dueDate! < today,
  canChange: !row.archivedAt && covers(ctx, can(ctx.grants, "crm.task.update"), row.ownerId),
  canArchive: !row.archivedAt && covers(ctx, can(ctx.grants, "crm.task.archive"), row.ownerId),
});

async function writeTask(tx: AppTx, id: string, set: PgUpdateSetSource<typeof activities>): Promise<Activity> {
  const [row] = await tx
    .update(activities)
    .set({ ...set, updatedAt: sql`now()` })
    .where(eq(activities.id, id))
    .returning();
  return row!;
}

const done = async (tx: AppTx, ctx: RequestContext, row: Activity, subjectName: string): Promise<Task> =>
  toTask(ctx, row, await userName(tx, row.ownerId), subjectName, await tenantToday(tx, ctx));

/** Active tasks in the caller's read scope, narrowed (never widened) by the owner filter. */
const taskScope = (ctx: RequestContext, scope: Scope, owner: "me" | "team" | "any"): Array<SQL | undefined> => [
  eq(activities.kind, "task"),
  isNull(activities.archivedAt),
  visibleActivities(ctx, scope),
  owner === "any" ? undefined : visibleActivities(ctx, owner === "me" ? "own" : "team"),
];

const taskRows = (tx: AppTx) => tx.select({ row: activities, ownerName: user.name }).from(activities).leftJoin(user, eq(user.id, activities.ownerId));

/**
 * Title, assignee or linked record contains the text. The rule of `subjectNames` is part of it: a task whose linked record the
 * caller cannot read matches nothing, not even by its title. Dropping it after the page query would still show in the cursor.
 */
function taskSearch(tx: AppTx, ctx: RequestContext, q: string | undefined): SQL | undefined {
  if (!q) return undefined;
  const text = likePattern(q);
  const onTask = or(ilike(activities.title, text), ilike(user.name, text));
  const [company, person, deal] = [can(ctx.grants, "directory.company.read"), can(ctx.grants, "directory.person.read"), can(ctx.grants, "crm.deal.read")];
  const one = { one: sql`1` };
  const personName = sql`${people.firstName} || ' ' || coalesce(${people.lastName}, '')`;
  return or(
    sql`false`, // no readable kind: nothing matches
    company
      ? and(eq(activities.subjectType, "company"), exists(tx.select(one).from(companies).where(and(eq(companies.id, activities.subjectId), visible(ctx, company, companies.ownerId), or(onTask, ilike(companies.name, text))))))
      : undefined,
    person
      ? and(eq(activities.subjectType, "person"), exists(tx.select(one).from(people).where(and(eq(people.id, activities.subjectId), visible(ctx, person, people.ownerId), or(onTask, ilike(personName, text))))))
      : undefined,
    deal
      ? and(eq(activities.subjectType, "deal"), exists(tx.select(one).from(deals).where(and(eq(deals.id, activities.subjectId), visibleDeals(ctx, deal), or(onTask, ilike(deals.name, text))))))
      : undefined,
  );
}

/** Drops rows whose subject the caller cannot read; maps the rest. */
async function readableTasks(tx: AppTx, ctx: RequestContext, rows: Array<{ row: Activity; ownerName: string | null }>, today: string): Promise<Task[]> {
  const names = await subjectNames(tx, ctx, rows.map((r) => r.row));
  return rows.flatMap((r) => {
    const name = names.get(`${r.row.subjectType}:${r.row.subjectId}`);
    return name === undefined ? [] : [toTask(ctx, r.row, r.ownerName, name, today)];
  });
}

const cursorShape = z.tuple([z.iso.date().refine(hasRealYear), z.uuid()]);
const encodeCursor = (dueDate: string, id: string) => Buffer.from(JSON.stringify([dueDate, id])).toString("base64url");
function decodeCursor(cursor: string): [string, string] {
  try {
    const r = cursorShape.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    if (r.success) return r.data;
  } catch {
    // fall through
  }
  throw invalid("cursor", "invalid cursor");
}

// ---------- reads ----------

/** My tasks: keyset page over (due_date, id), served by the two partial task indexes. */
export const listTasks = defineQuery({
  name: "crm.task.list",
  permission: "crm.task.read",
  input: listTasksInput,
  run: async ({ tx, ctx, input, scope }): Promise<{ items: Task[]; nextCursor: string | null; today: string }> => {
    const after = input.cursor ? decodeCursor(input.cursor) : undefined;
    const today = await tenantToday(tx, ctx);
    const due = {
      any: undefined,
      overdue: and(isNull(activities.completedAt), sql`${activities.dueDate} < ${today}::date`),
      today: sql`${activities.dueDate} = ${today}::date`,
      next7: sql`${activities.dueDate} between ${today}::date and ${today}::date + 6`,
    }[input.due];
    const rows = await taskRows(tx)
      .where(
        and(
          ...taskScope(ctx, scope, input.owner),
          taskSearch(tx, ctx, input.q),
          input.status === "open" ? isNull(activities.completedAt) : input.status === "done" ? isNotNull(activities.completedAt) : undefined,
          due,
          after ? sql`(${activities.dueDate}, ${activities.id}) > (${after[0]}::date, ${after[1]}::uuid)` : undefined,
        ),
      )
      .orderBy(asc(activities.dueDate), asc(activities.id))
      .limit(input.limit + 1);
    const page = rows.slice(0, input.limit);
    const last = page.at(-1);
    return {
      // shortcut: unreadable subjects are dropped after the page query, so a page may hold fewer than `limit` items and nextCursor
      // may encode a dropped row's [dueDate, id] (it only positions the keyset; the row itself is never returned).
      // Upgrade: a SQL subject predicate in the page query once Directory exports one.
      items: await readableTasks(tx, ctx, page, today),
      nextCursor: rows.length > input.limit && last ? encodeCursor(last.row.dueDate!, last.row.id) : null,
      today,
    };
  },
});

const CALENDAR_CAP = 500;

/** Open and done tasks due in [from, to] (at most 42 days), capped at 500. Read-only. */
export const getTaskCalendar = defineQuery({
  name: "crm.task.calendar",
  permission: "crm.task.read",
  input: taskCalendarInput,
  run: async ({ tx, ctx, input, scope }): Promise<{ items: Task[]; today: string; truncated: boolean }> => {
    const today = await tenantToday(tx, ctx);
    const rows = await taskRows(tx)
      .where(and(...taskScope(ctx, scope, input.owner), taskSearch(tx, ctx, input.q), sql`${activities.dueDate} between ${input.from}::date and ${input.to}::date`))
      .orderBy(asc(activities.dueDate), sql`${activities.completedAt} is not null`, asc(activities.id))
      .limit(CALENDAR_CAP + 1);
    return { items: await readableTasks(tx, ctx, rows.slice(0, CALENDAR_CAP), today), today, truncated: rows.length > CALENDAR_CAP };
  },
});

/** Record sections: null for a kind the caller cannot read; NotFoundError when the subject is unreadable. */
export async function getRecordActivities(
  ctx: RequestContext,
  input: SubjectRef,
): Promise<{ notes: { count: number; items: Note[] } | null; tasks: { openCount: number; items: Task[] } | null; today: string }> {
  const parsed = subjectRef.safeParse(input);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  const ref = parsed.data;
  return withTenant(ctx.tenantId, async (tx) => {
    const subjectName = await assertSubject(tx, ctx, ref, "read");
    const today = await tenantToday(tx, ctx);
    const notes = await readRecordNotes(tx, ctx, ref);
    const scope = can(ctx.grants, "crm.task.read");
    let tasks: { openCount: number; items: Task[] } | null = null;
    if (scope) {
      const where = and(
        ...taskScope(ctx, scope, "any"),
        eq(activities.subjectType, ref.subjectType),
        eq(activities.subjectId, ref.subjectId),
        isNull(activities.completedAt),
      );
      const [total] = await tx.select({ n: count() }).from(activities).where(where);
      const rows = await taskRows(tx).where(where).orderBy(asc(activities.dueDate), asc(activities.id)).limit(5);
      tasks = { openCount: total?.n ?? 0, items: rows.map((r) => toTask(ctx, r.row, r.ownerName, subjectName, today)) };
    }
    return { notes, tasks, today };
  });
}

// ---------- writes ----------

/** Owner defaults to the caller; another owner needs crm.task.create scope team/all (Q4) and must be an active member. */
export const createTask = defineMutation({
  name: "crm.task.create",
  permission: "crm.task.create",
  input: createTaskInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<Task> => {
    const caller = actor(ctx);
    const ownerId = input.ownerId ?? caller;
    const violation = ownerId === caller ? null : ownerRuleViolation(ctx, scope, ownerId, "crm.task.create");
    if (violation) throw new ForbiddenError(violation);
    await assertActiveMember(tx, ownerId); // membership before activities: removeMember's lock order
    const subjectName = await assertSubject(tx, ctx, input, "write");
    const [row] = await tx
      .insert(activities)
      .values({
        tenantId: ctx.tenantId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        kind: "task",
        title: input.title,
        dueDate: input.dueDate,
        body: input.text ? { text: input.text } : {},
        actorUserId: caller,
        ownerId,
      })
      .returning();
    audit({ action: "task.created", entityType: "task", entityId: row!.id, after: row });
    emit(CRM_TASK_CREATED, activityEvent(ctx, row!));
    return done(tx, ctx, row!, subjectName);
  },
});

/** Title, due date, description (null or "" clears) and assignee. Unchanged values are dropped; nothing changed: no audit, no event. */
export const updateTask = defineMutation({
  name: "crm.task.update",
  permission: "crm.task.update",
  input: updateTaskInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<Task> => {
    // Membership lock before the activity lock: removeMember's order (memberships, subjects, activities), so the two cannot deadlock.
    if (input.ownerId !== undefined) await assertActiveMember(tx, input.ownerId);
    const { row: before, subjectName } = await lockActivity(tx, ctx, scope, "task", input.id);
    const patch: Partial<Activity> = {};
    if (input.title !== undefined && input.title !== before.title) patch.title = input.title;
    if (input.dueDate !== undefined && input.dueDate !== before.dueDate) patch.dueDate = input.dueDate;
    if (input.ownerId !== undefined && input.ownerId !== before.ownerId) patch.ownerId = input.ownerId;
    if (input.text !== undefined && (input.text || "") !== (before.body.text ?? "")) patch.body = input.text ? { text: input.text } : {};
    const changed = Object.keys(patch);
    if (!changed.length) return done(tx, ctx, before, subjectName);
    if (patch.ownerId !== undefined) {
      const violation = ownerRuleViolation(ctx, scope, patch.ownerId, "crm.task.update");
      if (violation) throw new ForbiddenError(violation);
    }
    const after = await writeTask(tx, before.id, patch);
    const action = changed.length === 1 && patch.ownerId !== undefined ? "task.owner_changed" : "task.updated";
    audit({ action, entityType: "task", entityId: before.id, before, after });
    emit(CRM_TASK_UPDATED, activityEvent(ctx, after));
    return done(tx, ctx, after, subjectName);
  },
});

/** Complete (done: true) or reopen. Same state returns the task unchanged: no audit, no event. */
export const setTaskDone = defineMutation({
  name: "crm.task.setDone",
  permission: "crm.task.update",
  input: setTaskDoneInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<Task> => {
    const { row: before, subjectName } = await lockActivity(tx, ctx, scope, "task", input.id);
    if (input.done === (before.completedAt !== null)) return done(tx, ctx, before, subjectName);
    const after = await writeTask(tx, before.id, { completedAt: input.done ? sql`now()` : null });
    audit({ action: input.done ? "task.completed" : "task.reopened", entityType: "task", entityId: before.id, before, after });
    emit(input.done ? CRM_TASK_COMPLETED : CRM_TASK_REOPENED, activityEvent(ctx, after));
    return done(tx, ctx, after, subjectName);
  },
});

export const archiveTask = defineMutation({
  name: "crm.task.archive",
  permission: "crm.task.archive",
  input: idInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<void> => {
    const { row: before } = await lockActivity(tx, ctx, scope, "task", input.id);
    const after = await writeTask(tx, before.id, { archivedAt: sql`now()` });
    audit({ action: "task.archived", entityType: "task", entityId: before.id, before, after });
    emit(CRM_TASK_ARCHIVED, activityEvent(ctx, after));
  },
});
