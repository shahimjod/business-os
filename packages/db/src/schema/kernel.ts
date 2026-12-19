import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";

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

export const activities = pgTable(
  "activities",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    subjectType: text("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    kind: text("kind").notNull(),
    body: jsonb("body").notNull(),
    actorUserId: text("actor_user_id"),
  },
  (t) => [
    index("activities_subject_idx").on(t.tenantId, t.subjectType, t.subjectId, t.createdAt.desc()),
  ],
);
