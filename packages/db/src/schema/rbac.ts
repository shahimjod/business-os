import { sql } from "drizzle-orm";
import { boolean, check, index, uniqueIndex, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["active", "removed"] }).notNull().default("active"),
  },
  (t) => [unique().on(t.tenantId, t.userId)],
);

export const roles = pgTable("roles", {
  id: id(),
  createdAt: createdAt(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  key: text("key", { enum: ["owner", "admin", "accountant", "member", "viewer", "custom"] }).notNull(),
  isSystem: boolean("is_system").notNull().default(false),
}, (t) => [index("roles_tenant_idx").on(t.tenantId)]);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    permission: text("permission").notNull(),
    scope: text("scope", { enum: ["own", "team", "all"] }).notNull(),
  },
  (t) => [unique().on(t.tenantId, t.roleId, t.permission)],
);

export const membershipRoles = pgTable("membership_roles", {
  id: id(),
  createdAt: createdAt(),
  tenantId: tenantId(),
  membershipId: uuid("membership_id").notNull().references(() => memberships.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
}, (t) => [index("membership_roles_tenant_idx").on(t.tenantId)]);

export const teams = pgTable("teams", {
  id: id(),
  createdAt: createdAt(),
  tenantId: tenantId(),
  name: text("name").notNull(),
}, (t) => [
  index("teams_tenant_idx").on(t.tenantId),
  uniqueIndex("teams_tenant_name_uq").on(t.tenantId, sql`lower(${t.name})`),
]);

export const teamMembers = pgTable(
  "team_members",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [unique().on(t.tenantId, t.teamId, t.userId)],
);

export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    email: text("email").notNull(),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: text("invited_by").notNull().references(() => user.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("invitations_tenant_idx").on(t.tenantId), check("invitations_email_lowercase", sql`${t.email} = lower(btrim(${t.email}))`)],
);
