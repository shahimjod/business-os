import { sql } from "drizzle-orm";
import { index, uniqueIndex, boolean, char, check, integer, jsonb, pgTable, smallint, text, timestamp, unique } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";

export const fieldDefinitions = pgTable(
  "field_definitions",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    objectType: text("object_type").notNull(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    type: text("type", {
      enum: ["text", "long_text", "number", "money", "date", "datetime", "boolean", "select", "multi_select", "email", "url", "phone"],
    }).notNull(),
    options: jsonb("options"),
    required: boolean("required").notNull().default(false),
    helpText: text("help_text"),
    position: integer("position").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.tenantId, t.objectType, t.key)],
);

export const currencies = pgTable("currencies", {
  code: char("code", { length: 3 }).primaryKey(),
  name: text("name").notNull(),
  exponent: smallint("exponent").notNull(),
});

export const tenantCurrencies = pgTable(
  "tenant_currencies",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    code: char("code", { length: 3 }).notNull().references(() => currencies.code),
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => [unique().on(t.tenantId, t.code)],
);

export const taxRates = pgTable("tax_rates", {
  id: id(),
  createdAt: createdAt(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  rateBps: integer("rate_bps").notNull(),
  inclusive: boolean("inclusive").notNull().default(false),
  compound: boolean("compound").notNull().default(false),
  regionTag: text("region_tag"),
  reverseCharge: boolean("reverse_charge").notNull().default(false),
  // Why no VAT is charged: a Saudi invoice must say it (code for example VATEX-SA-32).
  category: text("category", { enum: ["standard", "zero", "exempt", "out_of_scope"] }),
  exemptionCode: text("exemption_code"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
}, (t) => [
  index("tax_rates_tenant_idx").on(t.tenantId),
  unique("tax_rates_tenant_id_id_uq").on(t.tenantId, t.id),
  check("tax_rates_category_chk", sql`${t.category} in ('standard','zero','exempt','out_of_scope')`),
  uniqueIndex("tax_rates_tenant_name_active_uq").on(t.tenantId, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
]);
