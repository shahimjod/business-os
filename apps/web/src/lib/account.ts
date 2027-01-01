import { and, desc, eq, gt } from "drizzle-orm";
import { membershipRoles, memberships, roles, session, user } from "@orbit/db";
import { withoutTenant, withTenant, type RequestContext } from "@orbit/core";

export type Me = { name: string; email: string; role: string };

/** The signed-in person as the organization shown knows them. Own data only, so it needs no permission. */
export async function getMe(ctx: RequestContext): Promise<Me> {
  const rows = await withTenant(ctx.tenantId, (tx) =>
    tx
      .select({ name: user.name, email: user.email, role: roles.name })
      .from(user)
      .leftJoin(memberships, and(eq(memberships.userId, user.id), eq(memberships.tenantId, ctx.tenantId)))
      .leftJoin(membershipRoles, eq(membershipRoles.membershipId, memberships.id))
      .leftJoin(roles, eq(roles.id, membershipRoles.roleId))
      .where(eq(user.id, ctx.userId!))
      .orderBy(roles.name),
  );
  return { name: rows[0]!.name, email: rows[0]!.email, role: rows.flatMap((r) => r.role ?? []).join(", ") };
}

export type Device = { id: string; createdAt: Date; ipAddress: string | null; userAgent: string | null };

/**
 * Where the person is signed in, newest first. Not Better Auth's listSessions: that one refuses anybody who signed in more
 * than a day ago, and it returns the session tokens.
 */
export function listDevices(userId: string): Promise<Device[]> {
  return withoutTenant((tx) =>
    tx
      .select({ id: session.id, createdAt: session.createdAt, ipAddress: session.ipAddress, userAgent: session.userAgent })
      .from(session)
      .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
      .orderBy(desc(session.createdAt)),
  );
}
