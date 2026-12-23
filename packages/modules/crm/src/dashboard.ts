import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { activities, deals, pipelines, tenants } from "@orbit/db";
import { activityReadFilter, defineQuery, NotFoundError } from "@orbit/core";
import { z } from "zod";
import type { MoneyTotal } from "./board";
import { ensureDefaultPipeline, visibleDeals } from "./internal";
import { loadStages, type StageKind } from "./pipelines-read";

export const DASHBOARD_MONTHS = 6;
export const DASHBOARD_WEEKS = 8;

export type StageSlice = { stageId: string; name: string; kind: StageKind; count: number; totals: MoneyTotal[] };
export type MonthSlice = { month: string; won: number; lost: number; wonTotals: MoneyTotal[] };
export type OwnerSlice = { ownerId: string; count: number; totals: MoneyTotal[] };
export type WeekSlice = { weekStart: string; count: number };
export type CrmDashboard = {
  pipeline: { id: string; name: string };
  pipelines: { id: string; name: string }[];
  byStage: StageSlice[];
  wonLost: MonthSlice[];
  byOwner: OwnerSlice[];
  activity: { total: number; weeks: WeekSlice[] };
};

/** Pure: the n month keys ending at `current` ("2026-12", 3) -> ["2026-10","2026-11","2026-12"]. */
export function monthKeys(current: string, n: number): string[] {
  const [y, m] = current.split("-").map((p) => parseInt(p, 10)) as [number, number];
  return Array.from({ length: n }, (_, i) => {
    const idx = y * 12 + (m - 1) - (n - 1 - i);
    return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
  });
}

/** Pure: the n Monday dates ending at `currentMonday` ("2026-12-21", 2) -> ["2026-12-14","2026-12-21"]. */
export function weekKeys(currentMonday: string, n: number): string[] {
  const base = Date.parse(`${currentMonday}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(base - (n - 1 - i) * 7 * 86_400_000).toISOString().slice(0, 10));
}

export const getCrmDashboard = defineQuery({
  name: "crm.dashboard.get",
  permission: "crm.deal.read",
  input: z.object({ pipelineId: z.uuid().optional() }),
  run: async ({ tx, ctx, scope, input }): Promise<CrmDashboard> => {
    // 1. Pipeline: chosen exactly as getBoard does.
    await ensureDefaultPipeline(tx, ctx);
    const active = await tx
      .select({ id: pipelines.id, name: pipelines.name, isDefault: pipelines.isDefault })
      .from(pipelines)
      .where(isNull(pipelines.archivedAt))
      .orderBy(asc(pipelines.position), asc(pipelines.id));
    const pipeline = input.pipelineId ? active.find((p) => p.id === input.pipelineId) : (active.find((p) => p.isDefault) ?? active[0]);
    if (!pipeline) throw new NotFoundError("pipeline");

    // 2. Visibility: the one predicate every statement below uses.
    const where = and(eq(deals.pipelineId, pipeline.id), visibleDeals(ctx, scope)) ?? sql`true`;

    // 3. Tenant time zone and the database clock.
    const [tenant] = await tx.select({ tz: tenants.timeZone }).from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
    const tz = tenant?.tz ?? "UTC";
    const clock = (
      await tx.execute<{ month: string; week: string }>(sql`select
        to_char(date_trunc('month', now() at time zone ${tz}::text), 'YYYY-MM') as month,
        to_char(date_trunc('week', now() at time zone ${tz}::text), 'YYYY-MM-DD') as week`)
    ).rows[0]!;

    // 4. byStage: open and closed deals alike, archived excluded, totals per currency.
    const stageRows = await tx
      .select({ stageId: deals.stageId, currency: deals.currency, count: sql<number>`count(*)::int`, amount: sql<string>`sum(${deals.amount})::text` })
      .from(deals)
      .where(and(where, isNull(deals.archivedAt)))
      .groupBy(deals.stageId, deals.currency)
      .orderBy(asc(deals.currency));
    const stages = await loadStages(tx, pipeline.id);
    const byStage: StageSlice[] = stages.map((s) => {
      const mine = stageRows.filter((r) => r.stageId === s.id);
      return {
        stageId: s.id,
        name: s.name,
        kind: s.kind,
        count: mine.reduce((n, r) => n + r.count, 0),
        totals: mine.map((r) => ({ currency: r.currency, amount: BigInt(r.amount) })),
      };
    });

        // 5. wonLost: last 6 tenant-local months, bound time zone, archived excluded. Group by ordinal so the $tz parameters match.
    const wonLostRows = (
      await tx.execute<{ m: string; status: "won" | "lost"; currency: string; count: number; amount: string }>(sql`
        select to_char(date_trunc('month', ${deals.closedAt} at time zone ${tz}::text), 'YYYY-MM') as m,
               ${deals.status} as status, ${deals.currency} as currency,
               count(*)::int as count, sum(${deals.amount})::text as amount
        from ${deals}
        where ${where} and ${deals.archivedAt} is null and ${deals.status} in ('won', 'lost')
          and ${deals.closedAt} >= (date_trunc('month', now() at time zone ${tz}::text) - interval '5 months') at time zone ${tz}::text
        group by 1, 2, 3`)
    ).rows;
    const wonLost: MonthSlice[] = monthKeys(clock.month, DASHBOARD_MONTHS).map((month) => {
      const mine = wonLostRows.filter((r) => r.m === month);
      return {
        month,
        won: mine.filter((r) => r.status === "won").reduce((n, r) => n + r.count, 0),
        lost: mine.filter((r) => r.status === "lost").reduce((n, r) => n + r.count, 0),
        wonTotals: mine
          .filter((r) => r.status === "won")
          .map((r) => ({ currency: r.currency, amount: BigInt(r.amount) }))
          .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0)),
      };
    });

    // 6. byOwner: open, non-archived deals, totals per currency, count desc then ownerId asc.
    const ownerRows = await tx
      .select({ ownerId: deals.ownerId, currency: deals.currency, count: sql<number>`count(*)::int`, amount: sql<string>`sum(${deals.amount})::text` })
      .from(deals)
      .where(and(where, isNull(deals.archivedAt), eq(deals.status, "open")))
      .groupBy(deals.ownerId, deals.currency)
      .orderBy(asc(deals.currency));
    const owners = new Map<string, OwnerSlice>();
    for (const r of ownerRows) {
      const slice = owners.get(r.ownerId) ?? { ownerId: r.ownerId, count: 0, totals: [] };
      slice.count += r.count;
      slice.totals.push({ currency: r.currency, amount: BigInt(r.amount) });
      owners.set(r.ownerId, slice);
    }
    const byOwner = [...owners.values()].sort((a, b) => b.count - a.count || (a.ownerId < b.ownerId ? -1 : 1));

    // 7. activity: non-archived notes and tasks the caller may read (kind + owner scope) on deals the caller can see in this
    //    pipeline (archived deals included: the work happened), created in the last 8 tenant-local weeks.
    const weekRows = (
      await tx.execute<{ w: string; count: number }>(sql`
        select to_char(date_trunc('week', ${activities.createdAt} at time zone ${tz}::text), 'YYYY-MM-DD') as w, count(*)::int as count
        from ${activities}
        join ${deals} on ${deals.id} = ${activities.subjectId} and ${activities.subjectType} = 'deal'
        where ${activities.tenantId} = ${ctx.tenantId} and ${where} and ${activities.archivedAt} is null and ${activityReadFilter(ctx)}
          and ${activities.createdAt} >= (date_trunc('week', now() at time zone ${tz}::text) - interval '7 weeks') at time zone ${tz}::text
        group by 1`)
    ).rows;
    const weeks: WeekSlice[] = weekKeys(clock.week, DASHBOARD_WEEKS).map((weekStart) => ({
      weekStart,
      count: weekRows.filter((r) => r.w === weekStart).reduce((n, r) => n + r.count, 0),
    }));

    return {
      pipeline: { id: pipeline.id, name: pipeline.name },
      pipelines: active.map((p) => ({ id: p.id, name: p.name })),
      byStage,
      wonLost,
      byOwner,
      activity: { total: weeks.reduce((n, w) => n + w.count, 0), weeks },
    };
  },
});