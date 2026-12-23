import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    actorUserId: text("actor_user_id"),
    via: text("via", { enum: ["ui", "api", "ai", "workflow", "system"] }).notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("audit_log_tenant_created_idx").on(t.tenantId, t.createdAt.desc()),
    index("audit_log_tenant_entity_created_idx").on(t.tenantId, t.entityType, t.entityId, t.createdAt.desc(), t.id.desc()),
  ],
);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("outbox_events_tenant_created_idx").on(t.tenantId, t.createdAt),
    index("outbox_events_pending_idx").on(t.availableAt).where(sql`${t.processedAt} is null`)],
);

/**
 * Record activities (spec §6.6): CRM notes and tasks on a polymorphic subject. No subject FK; the owning module checks the
 * subject is readable in the same transaction. Archive only (0020 revokes DELETE). Later modules extend the kind/subject CHECKs.
 */
export const activities = pgTable(
  "activities",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    tenantId: tenantId(),
    subjectType: text("subject_type").$type<"company" | "person" | "deal">().notNull(),
    subjectId: uuid("subject_id").notNull(),
    kind: text("kind").$type<"note" | "task">().notNull(),
    /** Notes `{ text }` (1..10,000 chars), tasks `{ text? }` (description); validated by the service. */
    body: jsonb("body").$type<{ text?: string }>().notNull().default({}),
    /** Creator. */
    actorUserId: text("actor_user_id"),
    /** Note author / task assignee: the record-scope owner. */
    ownerId: text("owner_id").notNull().references(() => user.id),
    title: text("title"),
    dueDate: date("due_date", { mode: "string" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    index("activities_subject_idx").on(t.tenantId, t.subjectType, t.subjectId, t.createdAt.desc(), t.id.desc()),
    index("activities_task_owner_due_idx").on(t.tenantId, t.ownerId, t.dueDate, t.id).where(sql`${t.kind} = 'task' and ${t.archivedAt} is null`),
    index("activities_task_due_idx").on(t.tenantId, t.dueDate, t.id).where(sql`${t.kind} = 'task' and ${t.archivedAt} is null`),
    index("activities_tenant_owner_idx").on(t.tenantId, t.ownerId),
    index("activities_tenant_created_idx").on(t.tenantId, t.createdAt),
    check("activities_kind_chk", sql`${t.kind} in ('note', 'task')`),
    check("activities_subject_type_chk", sql`${t.subjectType} in ('company', 'person', 'deal')`),
    check(
      "activities_shape_chk",
      sql`(${t.kind} = 'task' and ${t.title} is not null and ${t.dueDate} is not null) or (${t.kind} <> 'task' and ${t.title} is null and ${t.dueDate} is null and ${t.completedAt} is null)`,
    ),
    check("activities_title_chk", sql`length(${t.title}) between 1 and 200`),
    check("activities_body_chk", sql`jsonb_typeof(${t.body}) = 'object' and octet_length(${t.body}::text) <= 40000`),
  ],
);
