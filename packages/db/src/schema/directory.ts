import { sql } from "drizzle-orm";
import { foreignKey, index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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
    index("people_tenant_email_idx").on(t.tenantId, sql`lower(${t.email})`),
    index("people_tenant_company_idx").on(t.tenantId, t.companyId),
    index("people_tenant_name_key_idx").on(t.tenantId, t.nameKey, t.id),
    index("people_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
    index("people_tenant_owner_idx").on(t.tenantId, t.ownerId),
    // Target of the composite deals person FK (added in migration 0019).
    unique("people_tenant_id_id_uq").on(t.tenantId, t.id),
    // Migration 0013 hand-edits this to ON DELETE SET NULL (company_id): drizzle cannot express the PG15+ column list,
    // and plain SET NULL would also null tenant_id.
    foreignKey({ name: "people_tenant_company_fk", columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }).onDelete("set null"),
  ],
);
