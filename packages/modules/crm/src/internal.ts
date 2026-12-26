import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { activities, deals, memberships, pipelines, pipelineStages, tenants, user } from "@orbit/db";
import { actorFor, ForbiddenError, invalid, ValidationError, writeAudit, type AppTx, type RequestContext, type Scope } from "@orbit/core";
import { customFieldConditions, loadFieldDefinitions } from "@orbit/core/custom-fields";
import { visible as directoryVisible } from "@orbit/module-directory/service";
export const DEFAULT_PIPELINE = {
  name: "Sales",
  stages: [
    { name: "Lead", probabilityBps: 1000, kind: "open" },
    { name: "Qualified", probabilityBps: 2500, kind: "open" },
    { name: "Proposal", probabilityBps: 5000, kind: "open" },
    { name: "Negotiation", probabilityBps: 7500, kind: "open" },
    { name: "Won", probabilityBps: 10000, kind: "won" },
    { name: "Lost", probabilityBps: 0, kind: "lost" },
  ],
} as const;

export { invalid };
export const actor = actorFor("crm");

/**
 * Idempotent: seeds the default pipeline + stages only for a tenant with no pipeline rows at all (archived included).
 * The partial unique index pipelines_tenant_default_uq makes a concurrent seeder wait, then insert nothing.
 * Archiving the default moves is_default to another active pipeline (pipelines.ts), so some row keeps it.
 * A tenant whose pipelines exist without a default is never re-seeded; getBoard falls back to the first active pipeline.
 * Writes from inside read queries (listPipelines, getBoard): needs a read-write primary transaction, never a replica or read-only tx.
 */
export async function ensureDefaultPipeline(tx: AppTx, ctx: RequestContext): Promise<void> {
  const seeded = await tx.execute(sql`select 1 from ${pipelines} limit 1`);
  if (seeded.rows.length) return;
  const [p] = await tx
    .insert(pipelines)
    .values({ tenantId: ctx.tenantId, name: DEFAULT_PIPELINE.name, isDefault: true })
    // Targetless: an active non-default "Sales" (pipelines_tenant_name_uq) also means "insert nothing", never a 23505.
    .onConflictDoNothing()
    .returning({ id: pipelines.id });
  if (!p) return; // another transaction seeded it first
  await tx.insert(pipelineStages).values(
    DEFAULT_PIPELINE.stages.map((s, position) => ({ tenantId: ctx.tenantId, pipelineId: p.id, position, ...s })),
  );
  await writeAudit(tx, ctx, { action: "pipeline.seeded", entityType: "pipeline", entityId: p.id, after: DEFAULT_PIPELINE });
}

/** Directory's scope predicate on deals.owner_id. */
export const visibleDeals = (ctx: RequestContext, scope: Scope): SQL | undefined => directoryVisible(ctx, scope, deals.ownerId);

/** The same scope predicate on activities.owner_id (note author / task assignee). */
export const visibleActivities = (ctx: RequestContext, scope: Scope): SQL | undefined => directoryVisible(ctx, scope, activities.ownerId);

/** Read scope ANDed with the owner filter (which only narrows, never widens) and active rows. */
export const dealReadFilter = (ctx: RequestContext, scope: Scope, owner: "any" | "me" | "team"): SQL | undefined =>
  and(visibleDeals(ctx, scope), owner === "any" ? undefined : visibleDeals(ctx, owner === "me" ? "own" : "team"), isNull(deals.archivedAt));

/**
 * Locks the membership and says whether it is active. Take it before any record lock: removeMember locks memberships first.
 * It waits for a concurrent removeMember of this user (which locks the membership for update).
 */
export async function lockActiveMember(tx: AppTx, ownerId: string): Promise<boolean> {
  const [m] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.userId, ownerId), eq(memberships.status, "active")))
    .for("share");
  return !!m;
}

export const notActiveMember = (): ValidationError => invalid("ownerId", "not an active member of this organization");

/** owner_id references user(id) only: the owner must be an active member of this tenant (RLS-scoped memberships). */
export async function assertActiveMember(tx: AppTx, ownerId: string): Promise<void> {
  if (!(await lockActiveMember(tx, ownerId))) throw notActiveMember();
}

/** Why `scope` of `permission` may not hand records to ownerId, or null when it may (directory ownerRuleViolation). */
export const ownerRuleViolation = (ctx: RequestContext, scope: Scope, ownerId: string, permission: string): string | null =>
  scope === "own"
    ? `${permission} with scope team or all (change owner)`
    : scope === "team" && ![ctx.userId, ...ctx.teamUserIds].includes(ownerId)
      ? `${permission} with scope all (owner outside your teams)`
      : null;

/** The scope (null: no grant) covers a row owned by ownerId. Same rule as `visible`, for one row in memory. */
export const covers = (ctx: RequestContext, scope: Scope | null, ownerId: string): boolean =>
  !!scope && (scope === "all" || (!!ctx.userId && (ownerId === ctx.userId || (scope === "team" && ctx.teamUserIds.includes(ownerId)))));

/** Today in the tenant time zone, from the database clock (as the dashboard), as YYYY-MM-DD. */
export async function tenantToday(tx: AppTx, ctx: RequestContext): Promise<string> {
  // tenants has no RLS: always filter by id.
  const [r] = await tx
    .select({ today: sql<string>`(now() at time zone ${tenants.timeZone})::date::text` })
    .from(tenants)
    .where(eq(tenants.id, ctx.tenantId));
  if (!r) throw new ForbiddenError("crm: unknown tenant");
  return r.today;
}

/** Display name of a user (owner names on notes/tasks), as readAuditTimeline joins user.name. */
export async function userName(tx: AppTx, userId: string): Promise<string | null> {
  const [u] = await tx.select({ name: user.name }).from(user).where(eq(user.id, userId));
  return u?.name ?? null;
}

/** The `cf` filters of a deal query as conditions; definitions are read (RLS-scoped) only when there are any. */
export const dealCustomFilters = async (tx: AppTx, cf: string[] | undefined): Promise<SQL[]> =>
  cf?.length ? customFieldConditions(deals.customFields, await loadFieldDefinitions(tx, "deal"), cf) : [];
