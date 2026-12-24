import { isIP } from "node:net";
import { and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { memberships, membershipRoles, rolePermissions, session, teamMembers } from "@orbit/db";
import { withoutTenant, withTenant, type RequestContext, type Scope } from "@orbit/core";
import { auth, TRUSTED_IP_HEADER } from "./auth";

const peers = alias(teamMembers, "peers");

/** Tenant ids where the user has an active membership (SECURITY DEFINER lookup, no tenant context needed). */
export async function getActiveTenantIds(userId: string): Promise<string[]> {
  const r = await withoutTenant((tx) =>
    tx.execute<{ tenant_id: string }>(sql`select tenant_id from user_memberships(${userId})`),
  );
  return r.rows.map((m) => m.tenant_id);
}

/** Session -> tenant -> grants + team user ids. Redirects to /login without a session. Memoized per request. */
export const getRequestContext = cache(async (): Promise<RequestContext> => {
  const h = await headers();
  const s = await auth.api.getSession({ headers: h });
  if (!s) redirect("/login");
  const userId = s.user.id;
  const ip = h.get(TRUSTED_IP_HEADER)?.trim();

  // Cross-tenant lookup goes through the SECURITY DEFINER function, never owner credentials.
  const active = await getActiveTenantIds(userId);

  // A stored tenant is honored only while the membership is still active.
  const stored = s.session.activeTenantId as string | null | undefined;
  let tenantId = stored;
  if (!tenantId || !active.includes(tenantId)) {
    tenantId = active[0];
    if (!tenantId) redirect("/no-organization");
    const id = tenantId;
    await withoutTenant((tx) => tx.update(session).set({ activeTenantId: id }).where(eq(session.id, s.session.id)));
    // Removed from the organization the page shows: refuse this request and rebuild the shell (that page sends members to Home).
    if (stored) redirect("/no-organization");
  }

  const { grants, teamUserIds } = await withTenant(tenantId, async (tx) => {
    const grants = await tx
      .select({ permission: rolePermissions.permission, scope: rolePermissions.scope })
      .from(memberships)
      .innerJoin(membershipRoles, eq(membershipRoles.membershipId, memberships.id))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, membershipRoles.roleId))
      .where(and(eq(memberships.userId, userId), eq(memberships.status, "active")));
    const team = await tx
      .selectDistinct({ userId: peers.userId })
      .from(teamMembers)
      .innerJoin(peers, eq(peers.teamId, teamMembers.teamId))
      .where(eq(teamMembers.userId, userId));
    return { grants: grants as { permission: string; scope: Scope }[], teamUserIds: team.map((t) => t.userId) };
  });

  return {
    userId,
    tenantId,
    grants,
    teamUserIds,
    via: "ui",
    ip: ip && isIP(ip) ? ip : undefined, // a list is not an address: never guess which entry is real
    userAgent: h.get("user-agent") ?? undefined,
  };
});
