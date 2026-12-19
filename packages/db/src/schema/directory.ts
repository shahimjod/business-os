import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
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
    domain: text("domain"),
    website: text("website"),
    phone: text("phone"),
    industry: text("industry"),
    address: jsonb("address").$type<PostalAddress>(),
  },
  (t) => [
    index("companies_tenant_name_idx").on(t.tenantId, sql`lower(${t.name})`),
    index("companies_tenant_domain_idx").on(t.tenantId, t.domain),
    index("companies_tenant_owner_idx").on(t.tenantId, t.ownerId),
  ],
);

export const people = pgTable(
  "people",
  {
    ...shared(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    jobTitle: text("job_title"),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
  },
  (t) => [
    index("people_tenant_email_idx").on(t.tenantId, sql`lower(${t.email})`),
    index("people_tenant_company_idx").on(t.tenantId, t.companyId),
    index("people_tenant_name_idx").on(t.tenantId, sql`lower(${t.lastName})`, sql`lower(${t.firstName})`),
    index("people_tenant_owner_idx").on(t.tenantId, t.ownerId),
  ],
);
