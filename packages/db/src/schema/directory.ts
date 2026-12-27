import { sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";

export type PostalAddress = {
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  /** ISO 3166-1 alpha-2 */
  country?: string;
};

const shared = () => ({
  id: id(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  tenantId: tenantId(),
  ownerId: text("owner_id").notNull().references(() => user.id),
  customFields: jsonb("custom_fields").$type<Record<string, unknown>>().notNull().default({}),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const companies = pgTable(
  "companies",
  {
    ...shared(),
    name: text("name").notNull(),
    // Stored (not an expression index): lower() is not leakproof, so under forced RLS only a plain column serves keyset seeks.
    nameKey: text("name_key").generatedAlwaysAs(sql`lower(name)`),
    domain: text("domain"),
    website: text("website"),
    phone: text("phone"),
    industry: text("industry"),
    address: jsonb("address").$type<PostalAddress>(),
  },
  (t) => [
    index("companies_tenant_name_key_idx").on(t.tenantId, t.nameKey, t.id),
    index("companies_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
    index("companies_tenant_domain_idx").on(t.tenantId, t.domain),
    index("companies_tenant_owner_idx").on(t.tenantId, t.ownerId),
    // Read only inside search_company_ids (migration 0023): ILIKE is not leakproof, so forced RLS keeps it from other queries.
    index("companies_search_idx").using("gin", t.name.op("gin_trgm_ops"), t.domain.op("gin_trgm_ops")),
    // Target of tenant-scoped composite FKs: a reference can never point into another tenant.
    unique("companies_tenant_id_id_uq").on(t.tenantId, t.id),
  ],
);

export const people = pgTable(
  "people",
  {
    ...shared(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    nameKey: text("name_key").generatedAlwaysAs(sql`lower(coalesce(last_name, '') || ' ' || first_name)`),
    email: text("email"),
    phone: text("phone"),
    jobTitle: text("job_title"),
    companyId: uuid("company_id"),
  },
  (t) => [
    // The plain column (services store it in lower case): lower() is not leakproof, so an index on it is no use under forced RLS.
    index("people_tenant_email_idx").on(t.tenantId, t.email),
    index("people_tenant_company_idx").on(t.tenantId, t.companyId),
    index("people_tenant_name_key_idx").on(t.tenantId, t.nameKey, t.id),
    index("people_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
    index("people_tenant_owner_idx").on(t.tenantId, t.ownerId),
    // As companies_search_idx, for search_people_ids: the expression must match the one in the function.
    index("people_search_idx").using("gin", sql`(${t.firstName} || ' ' || coalesce(${t.lastName}, '')) gin_trgm_ops`, t.email.op("gin_trgm_ops")),
    // Target of the composite deals person FK (added in migration 0019).
    unique("people_tenant_id_id_uq").on(t.tenantId, t.id),
    // Migration 0013 hand-edits this to ON DELETE SET NULL (company_id): drizzle cannot express the PG15+ column list,
    // and plain SET NULL would also null tenant_id.
    foreignKey({ name: "people_tenant_company_fk", columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }).onDelete("set null"),
  ],
);

/**
 * One merge of two companies or two people: what undo needs. No foreign keys on the record ids (two kinds; records are never deleted).
 * A table of its own, not columns on the record: `moved` names linked records that a reader of the company may not see.
 */
export const recordMerges = pgTable(
  "record_merges",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    kind: text("kind").$type<"company" | "person">().notNull(),
    keptId: uuid("kept_id").notNull(),
    mergedId: uuid("merged_id").notNull(),
    mergedBy: text("merged_by").notNull().references(() => user.id),
    /** Ids of the records whose link moved from the merged to the kept record. */
    moved: jsonb("moved").$type<{ people: string[]; deals: string[]; activities: string[] }>().notNull(),
    /** Empty fields of the kept record that got a value; custom fields as `customFields.<key>`. */
    filled: jsonb("filled").$type<Record<string, { old: unknown; new: unknown }>>().notNull(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("record_merges_active_uq").on(t.tenantId, t.mergedId).where(sql`${t.undoneAt} is null`),
    check("record_merges_kind_chk", sql`${t.kind} in ('company', 'person')`),
    check("record_merges_distinct_chk", sql`${t.keptId} <> ${t.mergedId}`),
    check("record_merges_json_chk", sql`jsonb_typeof(${t.moved}) = 'object' and jsonb_typeof(${t.filled}) = 'object'`),
  ],
);
