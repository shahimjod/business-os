import { sql } from "drizzle-orm";
import { check, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { tenantId } from "./_helpers";
import { user } from "./auth";

/** How much of a limited action a user has used in the window that began at `windowStart`. */
export const usageCounters = pgTable(
  "usage_counters",
  {
    tenantId: tenantId(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    used: integer("used").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.userId, t.action] }), check("usage_counters_used_chk", sql`${t.used} >= 0`)],
);
