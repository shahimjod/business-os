import { char, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  region: text("region").notNull().default("us"),
  baseCurrency: char("base_currency", { length: 3 }).notNull().default("USD"),
  timeZone: text("time_zone").notNull().default("UTC"),
  fiscalYearStartMonth: smallint("fiscal_year_start_month").notNull().default(1),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  status: text("status", { enum: ["trial", "active", "read_only"] }).notNull().default("trial"),
});
