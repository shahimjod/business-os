import { asc } from "drizzle-orm";
import { roles, teamMembers, teams } from "@orbit/db";
import { can, ForbiddenError, withTenant, type RequestContext } from "@orbit/core";

// shortcut: @orbit/module-org has no listRoles/listTeams queries yet; these RLS-scoped reads live here until it does.

export type RoleOption = { id: string; key: string; name: string };
export type TeamRow = { id: string; name: string; userIds: string[] };

const ROLE_ORDER = ["owner", "admin", "member", "viewer", "custom"];

/** The tenant's roles, system roles first in rank order. Requires org.member.read. */
export function listRoles(ctx: RequestContext): Promise<RoleOption[]> {
  if (!can(ctx.grants, "org.member.read")) throw new ForbiddenError("org.member.read");
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.select({ id: roles.id, key: roles.key, name: roles.name }).from(roles).orderBy(asc(roles.name));
    return rows.sort((a, b) => ROLE_ORDER.indexOf(a.key) - ROLE_ORDER.indexOf(b.key));
  });
}

/** The tenant's teams with member user ids. Requires org.member.read. */
export function listTeams(ctx: RequestContext): Promise<TeamRow[]> {
  if (!can(ctx.grants, "org.member.read")) throw new ForbiddenError("org.member.read");
  return withTenant(ctx.tenantId, async (tx) => {
    const ts = await tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name));
    const ms = await tx.select({ teamId: teamMembers.teamId, userId: teamMembers.userId }).from(teamMembers);
    return ts.map((t) => ({ ...t, userIds: ms.filter((m) => m.teamId === t.id).map((m) => m.userId) }));
  });
}

