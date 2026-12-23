import { desc, eq, inArray } from "drizzle-orm";
import { auditLog, tenants, user } from "@orbit/db";
import { can, withTenant, type RequestContext } from "@orbit/core";
import type { MessageKey } from "@orbit/core/i18n";

export const CHECKLIST = [
  { key: "profile", action: "tenant.updated", href: "/settings/organization" },
  { key: "invite", action: "member.invited", href: "/settings/members" },
  { key: "taxRate", action: "tax_rate.created", href: "/settings/tax-rates" },
] as const;

/** Avatar initials: first letters of the first and last words ("Ada Lovelace" gives "AL"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = (w: string) => [...w][0]!.toUpperCase();
  return words.length === 1 ? first(words[0]!) : first(words[0]!) + first(words.at(-1)!);
}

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
    const seen = await tx
      .selectDistinct({ action: auditLog.action })
      .from(auditLog)
      .where(inArray(auditLog.action, CHECKLIST.map((c) => c.action)));
    const actions = new Set(seen.map((s) => s.action));
    const done = Object.fromEntries(CHECKLIST.map((c) => [c.key, actions.has(c.action)])) as HomeData["done"];
    return { org: org!, activity, done };
  });
}
