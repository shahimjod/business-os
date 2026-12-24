import { and, desc, eq } from "drizzle-orm";
import { auditLog, invitations, taxRates, tenants, user } from "@orbit/db";
import { can, withTenant, type RequestContext } from "@orbit/core";
import type { MessageKey } from "@orbit/core/i18n";

export const CHECKLIST = [
  { key: "profile", href: "/settings/organization" },
  { key: "invite", href: "/settings/members" },
  { key: "taxRate", href: "/settings/tax-rates" },
] as const;

/** Week-over-week delta line for a figure; `n` is the absolute change. */
export function formatDelta(now: number, weekAgo: number): { key: MessageKey; n?: number } {
  const d = now - weekAgo;
  if (d > 0) return { key: "home.figures.up", n: d };
  if (d < 0) return { key: "home.figures.down", n: -d };
  return { key: "home.figures.same" };
}

export type HomeData = {
  org: { name: string; trialEndsAt: Date | null; status: string };
  /** null when the user lacks org.audit.read. */
  activity: { id: string; action: string; actorName: string | null; createdAt: Date }[] | null;
  done: Record<(typeof CHECKLIST)[number]["key"], boolean>;
};

/**
 * Home reads for the active tenant (RLS-scoped). The feed exposes only action, actor and time, never the
 * audit before/after payloads, and only for users holding org.audit.read.
 */
export function getHomeData(ctx: RequestContext): Promise<HomeData> {
  return withTenant(ctx.tenantId, async (tx) => {
    const [org] = await tx
      .select({ name: tenants.name, trialEndsAt: tenants.trialEndsAt, status: tenants.status })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId));
    const activity = !can(ctx.grants, "org.audit.read")
      ? null
      : await tx
          .select({ id: auditLog.id, action: auditLog.action, actorName: user.name, createdAt: auditLog.createdAt })
          .from(auditLog)
          .leftJoin(user, eq(user.id, auditLog.actorUserId))
          .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
          .limit(20);
    // Invitations and tax rates are never deleted (revoked or archived), so any row means the step is done.
    // The profile has no table of its own: read only the audit rows about the organization itself.
    // shortcut: also filters through exports and organization switches, add a partial index if Home gets slow.
    const profile = await tx
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(and(eq(auditLog.entityType, "tenant"), eq(auditLog.entityId, ctx.tenantId), eq(auditLog.action, "tenant.updated")))
      .limit(1);
    const invite = await tx.select({ id: invitations.id }).from(invitations).limit(1);
    const taxRate = await tx.select({ id: taxRates.id }).from(taxRates).limit(1);
    const done = { profile: profile.length > 0, invite: invite.length > 0, taxRate: taxRate.length > 0 };
    return { org: org!, activity, done };
  });
}
