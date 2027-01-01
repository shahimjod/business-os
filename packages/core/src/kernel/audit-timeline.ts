import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { activities, auditLog, user } from "@orbit/db";
import { z } from "zod";
import { hasRealYear } from "../contact/input";
import { can } from "../rbac/can";
import type { AppTx } from "../tenancy/with-tenant";
import { activityReadFilter, type ActivityKind } from "./activity-kinds";
import type { RequestContext } from "./context";
import { ValidationError } from "./errors";

/** One record timeline entry: an audit row or an activity (note/task). Flat and additive so audit-only consumers keep working. */
export type TimelineItem = {
  id: string;
  source: "audit" | "activity";
  /** Activity rows: "note.created" | "task.created". */
  action: string;
  actorName: string | null;
  createdAt: Date;
  /** [] for activity rows. */
  changedFields: string[];
  /** Audit rows only. */
  via?: string;
  /** Audit rows only, and only with org.audit.values. */
  before?: unknown;
  after?: unknown;
  /** Deal audit rows that set a lost reason. For every reader of the record, unlike before/after. */
  lostReason?: string;
  /** Activity rows only. */
  activity?: {
    kind: ActivityKind;
    text: string | null;
    title: string | null;
    dueDate: string | null;
    completedAt: Date | null;
    ownerId: string;
    ownerName: string | null;
  };
};
export type Timeline = { items: TimelineItem[]; nextCursor: string | null };

const PAGE = 20;
const HIDDEN = new Set(["id", "tenantId", "updatedAt", "nameKey"]);

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
// Sorted keys: before/after may come from different writers, so nested key order must not count as a change.
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([k, x]) => [k, canonical(x)])) : v;
const differs = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) !== JSON.stringify(canonical(b));

/** Sorted top-level keys whose value differs; customFields is reported per key as customFields.<key>. */
export function changedFields(before: unknown, after: unknown): string[] {
  const b = obj(before);
  const a = obj(after);
  const out: string[] = [];
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (HIDDEN.has(k) || !differs(b[k], a[k])) continue;
    if (k !== "customFields") {
      out.push(k);
      continue;
    }
    const bc = obj(b[k]);
    const ac = obj(a[k]);
    for (const ck of new Set([...Object.keys(bc), ...Object.keys(ac)])) if (differs(bc[ck], ac[ck])) out.push(`customFields.${ck}`);
  }
  return out.sort();
}

// Full microsecond precision: a millisecond Date in the cursor would skip rows within the same millisecond.
const createdAtKey = (col: AnyPgColumn) => sql<string>`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const encodeCursor = (createdAt: string, id: string) => Buffer.from(JSON.stringify([createdAt, id])).toString("base64url");
function decodeCursor(cursor: string): [string, string] {
  try {
    const r = z.tuple([z.iso.datetime({ precision: 6 }).refine(hasRealYear), z.uuid()]).safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    if (r.success) return r.data;
  } catch {
    // fall through
  }
  throw new ValidationError([{ code: "custom", path: ["cursor"], message: "invalid cursor", input: undefined }]);
}

const ownerUser = alias(user, "owner_user");
const olderThan = (createdAt: AnyPgColumn, id: AnyPgColumn, after: [string, string] | undefined): SQL | undefined =>
  after ? sql`(${createdAt}, ${id}) < (${after[0]}::timestamptz, ${after[1]}::uuid)` : undefined;

/** The reason this audit row gave a lost deal, if it gave one: the only stored value shown without org.audit.values. */
function lostReasonOf(before: unknown, after: unknown): { lostReason?: string } {
  const reason = obj(after).lostReason;
  return typeof reason === "string" && reason !== "" && reason !== obj(before).lostReason ? { lostReason: reason } : {};
}

/**
 * One keyset page (newest first) of a record's audit rows merged with its activities (UNION ALL, one cursor `[createdAt µs, id]`,
 * the same format audit-only pages used). The caller must check record read access first. Both branches read under RLS and
 * filter on tenant_id; activities are non-archived rows whose kind and owner the caller's crm.<kind>.read scope covers.
 * before/after appear only on audit rows and only with org.audit.values.
 */
export async function readRecordTimeline(
  tx: AppTx,
  ctx: RequestContext,
  entity: { entityType: string; entityId: string; cursor?: string | undefined },
): Promise<Timeline> {
  const after = entity.cursor ? decodeCursor(entity.cursor) : undefined;
  // Each branch is ordered and limited on its own (tenant, type, id, created_at desc, id desc) index before the merge.
  const audits = tx
    .select({
      id: auditLog.id,
      source: sql<"audit" | "activity">`'audit'::text`,
      action: auditLog.action,
      actorName: user.name,
      via: sql<string | null>`${auditLog.via}`,
      createdAt: auditLog.createdAt,
      key: createdAtKey(auditLog.createdAt),
      before: auditLog.before,
      after: auditLog.after,
      kind: sql<ActivityKind | null>`null::text`,
      text: sql<string | null>`null::text`,
      title: sql<string | null>`null::text`,
      dueDate: sql<string | null>`null::text`,
      completedAt: sql<Date | null>`null::timestamptz`.mapWith(activities.completedAt),
      ownerId: sql<string | null>`null::text`,
      ownerName: sql<string | null>`null::text`,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorUserId))
    .where(
      and(
        eq(auditLog.tenantId, ctx.tenantId),
        eq(auditLog.entityType, entity.entityType),
        eq(auditLog.entityId, entity.entityId),
        olderThan(auditLog.createdAt, auditLog.id, after),
      ),
    )
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(PAGE + 1);
  const acts = tx
    .select({
      id: activities.id,
      source: sql<"audit" | "activity">`'activity'::text`,
      action: sql<string>`${activities.kind} || '.created'`,
      actorName: user.name,
      via: sql<string | null>`null::text`,
      createdAt: activities.createdAt,
      key: createdAtKey(activities.createdAt),
      before: sql<unknown>`null::jsonb`,
      after: sql<unknown>`null::jsonb`,
      kind: sql<ActivityKind | null>`${activities.kind}`,
      text: sql<string | null>`${activities.body}->>'text'`,
      title: sql<string | null>`${activities.title}`,
      dueDate: sql<string | null>`${activities.dueDate}::text`,
      completedAt: sql<Date | null>`${activities.completedAt}`.mapWith(activities.completedAt),
      ownerId: sql<string | null>`${activities.ownerId}`,
      ownerName: sql<string | null>`${ownerUser.name}`,
    })
    .from(activities)
    .leftJoin(user, eq(user.id, activities.actorUserId))
    .leftJoin(ownerUser, eq(ownerUser.id, activities.ownerId))
    .where(
      and(
        eq(activities.tenantId, ctx.tenantId),
        sql`${activities.subjectType} = ${entity.entityType}`,
        eq(activities.subjectId, entity.entityId),
        isNull(activities.archivedAt),
        activityReadFilter(ctx),
        olderThan(activities.createdAt, activities.id, after),
      ),
    )
    .orderBy(desc(activities.createdAt), desc(activities.id))
    .limit(PAGE + 1);
  const rows = await audits.unionAll(acts).orderBy(desc(auditLog.createdAt), desc(auditLog.id)).limit(PAGE + 1);
  const values = !!can(ctx.grants, "org.audit.values");
  const page = rows.slice(0, PAGE);
  const last = page.at(-1);
  return {
    items: page.map((r): TimelineItem =>
      r.source === "audit"
        ? {
            id: r.id,
            source: "audit",
            action: r.action,
            actorName: r.actorName,
            via: r.via!,
            createdAt: r.createdAt,
            changedFields: changedFields(r.before, r.after),
            ...(entity.entityType === "deal" ? lostReasonOf(r.before, r.after) : {}),
            ...(values ? { before: r.before, after: r.after } : {}),
          }
        : {
            id: r.id,
            source: "activity",
            action: r.action,
            actorName: r.actorName,
            createdAt: r.createdAt,
            changedFields: [],
            activity: {
              kind: r.kind!,
              text: r.text,
              title: r.title,
              dueDate: r.dueDate,
              completedAt: r.completedAt,
              ownerId: r.ownerId!,
              ownerName: r.ownerName,
            },
          },
    ),
    nextCursor: rows.length > PAGE && last ? encodeCursor(last.key, last.id) : null,
  };
}

export type AuditFeedItem = { id: string; action: string; actorName: string | null; createdAt: Date };

/**
 * One keyset page (newest first) of the audit rows of the caller's organization: who did what and when, never the values and
 * never the record. Everybody's rows only with org.audit.values (Owners and Admins); with org.audit.read the caller's own.
 * null without either. ValidationError for a cursor this function did not write.
 */
export async function readAuditFeed(
  tx: AppTx,
  ctx: RequestContext,
  input: { limit: number; cursor?: string | undefined },
): Promise<{ items: AuditFeedItem[]; nextCursor: string | null } | null> {
  const everybody = !!can(ctx.grants, "org.audit.values");
  if (!everybody && !(ctx.userId && can(ctx.grants, "org.audit.read"))) return null;
  const after = input.cursor ? decodeCursor(input.cursor) : undefined;
  const rows = await tx
    .select({ id: auditLog.id, action: auditLog.action, actorName: user.name, createdAt: auditLog.createdAt, key: createdAtKey(auditLog.createdAt) })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorUserId))
    // shortcut: no index on the actor, so own rows are found by walking the organization's; add one when this page gets slow
    .where(
      and(
        eq(auditLog.tenantId, ctx.tenantId),
        everybody ? undefined : eq(auditLog.actorUserId, ctx.userId!),
        olderThan(auditLog.createdAt, auditLog.id, after),
      ),
    )
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return {
    items: page.map(({ id, action, actorName, createdAt }) => ({ id, action, actorName, createdAt })),
    nextCursor: rows.length > input.limit && last ? encodeCursor(last.key, last.id) : null,
  };
}
