import { and, eq } from "drizzle-orm";
import { membershipRoles, memberships, roles, user } from "@orbit/db";
import { withTenant, type RequestContext } from "@orbit/core";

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
      .where(eq(user.id, ctx.userId))
      .orderBy(roles.name),
  );
  return { name: rows[0]!.name, email: rows[0]!.email, role: rows.flatMap((r) => r.role ?? []).join(", ") };
}
