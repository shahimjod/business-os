import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";
import { companies, people } from "./directory";
import { currencies } from "./settings";

const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const archivedAt = () => timestamp("archived_at", { withTimezone: true });

export const pipelines = pgTable(
  "pipelines",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    isDefault: boolean("is_default").notNull().default(false),
    archivedAt: archivedAt(),
  },
  (t) => [
    unique("pipelines_tenant_id_id_uq").on(t.tenantId, t.id),
    uniqueIndex("pipelines_tenant_name_uq").on(t.tenantId, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
    // One default per tenant, ever (it stays set when archived): the lazy seed's ON CONFLICT target.
    uniqueIndex("pipelines_tenant_default_uq").on(t.tenantId).where(sql`${t.isDefault}`),
    check("pipelines_name_chk", sql`length(${t.name}) between 1 and 80`),
  ],
);

export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    pipelineId: uuid("pipeline_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    probabilityBps: smallint("probability_bps").notNull(),
    kind: text("kind").$type<"open" | "won" | "lost">().notNull(),
    archivedAt: archivedAt(),
  },
  (t) => [
    unique("pipeline_stages_tenant_id_id_uq").on(t.tenantId, t.id),
    // Target of the deal FK: the database guarantees a deal's stage belongs to the deal's pipeline.
    unique("pipeline_stages_tenant_pipeline_id_uq").on(t.tenantId, t.pipelineId, t.id),
    foreignKey({ name: "pipeline_stages_tenant_pipeline_fk", columns: [t.tenantId, t.pipelineId], foreignColumns: [pipelines.tenantId, pipelines.id] }),
    index("pipeline_stages_tenant_pipeline_position_idx").on(t.tenantId, t.pipelineId, t.position),
    check("pipeline_stages_name_chk", sql`length(${t.name}) between 1 and 60`),
    check("pipeline_stages_probability_chk", sql`${t.probabilityBps} between 0 and 10000`),
    check("pipeline_stages_kind_chk", sql`${t.kind} in ('open','won','lost')`),
  ],
);

export const deals = pgTable(
  "deals",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    ownerId: text("owner_id").notNull().references(() => user.id),
    customFields: jsonb("custom_fields").$type<Record<string, unknown>>().notNull().default({}),
    archivedAt: archivedAt(),
    name: text("name").notNull(),
    // Stored (not an expression index): lower() is not leakproof, so under forced RLS only a plain column serves keyset seeks.
    nameKey: text("name_key").generatedAlwaysAs(sql`lower(name)`),
    pipelineId: uuid("pipeline_id").notNull(),
    stageId: uuid("stage_id").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull().default(sql`0`), // sql: drizzle-kit cannot serialise a bigint literal
    currency: char("currency", { length: 3 }).notNull().references(() => currencies.code),
    companyId: uuid("company_id"),
    personId: uuid("person_id"),
    expectedCloseDate: date("expected_close_date", { mode: "string" }),
    status: text("status").$type<"open" | "won" | "lost">().notNull().default("open"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    lostReason: text("lost_reason"),
  },
  (t) => [
    unique("deals_tenant_id_id_uq").on(t.tenantId, t.id),
    index("deals_tenant_name_key_idx").on(t.tenantId, t.nameKey, t.id),
    index("deals_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
    index("deals_tenant_owner_idx").on(t.tenantId, t.ownerId),
    // As companies_search_idx, for search_deal_ids.
    index("deals_search_idx").using("gin", t.name.op("gin_trgm_ops")),
    index("deals_tenant_company_idx").on(t.tenantId, t.companyId),
    index("deals_tenant_person_idx").on(t.tenantId, t.personId),
    index("deals_board_idx").on(t.tenantId, t.pipelineId, t.stageId, t.updatedAt, t.id),
    foreignKey({
      name: "deals_tenant_stage_fk",
      columns: [t.tenantId, t.pipelineId, t.stageId],
      foreignColumns: [pipelineStages.tenantId, pipelineStages.pipelineId, pipelineStages.id],
    }),
    // Migration 0019 hand-edits both to ON DELETE SET NULL (<col>): plain SET NULL would also null tenant_id.
    foreignKey({ name: "deals_tenant_company_fk", columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }).onDelete("set null"),
    foreignKey({ name: "deals_tenant_person_fk", columns: [t.tenantId, t.personId], foreignColumns: [people.tenantId, people.id] }).onDelete("set null"),
    check("deals_name_chk", sql`length(${t.name}) between 1 and 200`),
    check("deals_amount_chk", sql`${t.amount} >= 0 and ${t.amount} < 1000000000000000`),
    check("deals_status_chk", sql`${t.status} in ('open','won','lost')`),
    check("deals_lost_reason_chk", sql`length(${t.lostReason}) <= 500`),
    check("deals_closed_consistent", sql`(${t.status} = 'open') = (${t.closedAt} is null) and (${t.status} = 'lost' or ${t.lostReason} is null)`),
  ],
);
