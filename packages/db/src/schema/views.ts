import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";

export const savedViews = pgTable(
  "saved_views",
  {
    id: id(),
    tenantId: tenantId(),
    ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    module: text("module").notNull(),
    name: text("name").notNull(),
    query: jsonb("query").$type<Record<string, unknown>>().notNull(),
    shared: boolean("shared").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("saved_views_tenant_module_owner_idx").on(t.tenantId, t.module, t.ownerId),
    uniqueIndex("saved_views_owner_name_uq").on(t.tenantId, t.ownerId, t.module, sql`lower(${t.name})`),
    check("saved_views_module_chk", sql`${t.module} in ('directory.company','directory.person')`),
    check("saved_views_name_chk", sql`length(${t.name}) between 1 and 80`),
    check("saved_views_query_size_chk", sql`pg_column_size(${t.query}) <= 4096`),
    check("saved_views_query_object_chk", sql`jsonb_typeof(${t.query}) = 'object'`),
  ],
);
