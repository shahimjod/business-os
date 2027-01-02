import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { deals, pipelines } from "@orbit/db";
import { can, defineQuery, NotFoundError } from "@orbit/core";
import { readableCompanyNames } from "@orbit/module-directory/service";
import { z } from "zod";
import { dealCustomFilters, dealReadFilter, ensureDefaultPipeline, tenantToday } from "./internal";
import { loadStages, type StageView } from "./pipelines-read";
import { dealViewQuery } from "./view-schema";

export type MoneyTotal = { currency: string; amount: bigint };
export type BoardCard = {
  id: string;
  name: string;
  amount: bigint;
  currency: string;
  ownerId: string;
  companyId: string | null;
  companyName: string | null;
  expectedCloseDate: string | null;
  stageId: string;
  /** Set on cards of Lost stages only. */
  lostReason?: string | null;
  canChange: boolean;
};
export type BoardColumn = StageView & { count: number; totals: MoneyTotal[]; cards: BoardCard[] };
/** `today` is the tenant's date. */
export type Board = { pipeline: { id: string; name: string }; pipelines: { id: string; name: string }[]; columns: BoardColumn[]; today: string };


export const getBoard = defineQuery({
  name: "crm.board.get",
  permission: "crm.deal.read",
  input: z.object({
    pipelineId: z.uuid().optional(),
    owner: z.enum(["any", "me", "team"]).default("any"),
    perStage: z.number().int().min(1).max(50).default(25),
    cf: dealViewQuery.shape.cf,
  }),
  run: async ({ tx, ctx, scope, input }): Promise<Board> => {
    await ensureDefaultPipeline(tx, ctx);
    const active = await tx
      .select({ id: pipelines.id, name: pipelines.name, isDefault: pipelines.isDefault })
      .from(pipelines)
      .where(isNull(pipelines.archivedAt))
      .orderBy(asc(pipelines.position), asc(pipelines.id));
    // A tenant can have no default (an active non-default "Sales" blocks the seed): fall back to the first by position.
    const pipeline = input.pipelineId ? active.find((p) => p.id === input.pipelineId) : (active.find((p) => p.isDefault) ?? active[0]);
    if (!pipeline) throw new NotFoundError("pipeline"); // unknown, archived, other tenant (RLS), or no active pipeline at all

    const where = and(eq(deals.pipelineId, pipeline.id), dealReadFilter(ctx, scope, input.owner), ...(await dealCustomFilters(tx, input.cf)));
    const ranked = tx
      .select({
        id: deals.id,
        name: deals.name,
        amount: deals.amount,
        currency: deals.currency,
        ownerId: deals.ownerId,
        companyId: deals.companyId,
        expectedCloseDate: deals.expectedCloseDate,
        stageId: deals.stageId,
        lostReason: deals.lostReason,
        rn: sql<number>`row_number() over (partition by ${deals.stageId} order by ${deals.updatedAt} desc, ${deals.id} desc)`.as("rn"),
      })
      .from(deals)
      .where(where)
      .as("ranked");
    const cards = await tx
      .select({
        id: ranked.id,
        name: ranked.name,
        amount: ranked.amount,
        currency: ranked.currency,
        ownerId: ranked.ownerId,
        companyId: ranked.companyId,
        expectedCloseDate: ranked.expectedCloseDate,
        stageId: ranked.stageId,
        lostReason: ranked.lostReason,
      })
      .from(ranked)
      .where(lte(ranked.rn, input.perStage))
      .orderBy(asc(ranked.stageId), asc(ranked.rn));
    const sums = await tx
      .select({ stageId: deals.stageId, currency: deals.currency, count: sql<number>`count(*)::int`, amount: sql<string>`sum(${deals.amount})::text` })
      .from(deals)
      .where(where)
      .groupBy(deals.stageId, deals.currency)
      .orderBy(asc(deals.currency));
    const stages = await loadStages(tx, pipeline.id);

    const companyNameOf = await readableCompanyNames(tx, ctx, cards.flatMap((c) => (c.companyId ? [c.companyId] : [])));
    const updateScope = can(ctx.grants, "crm.deal.update");
    const mayChange = (ownerId: string) =>
      !!updateScope && (updateScope === "all" || ownerId === ctx.userId || (updateScope === "team" && ctx.teamUserIds.includes(ownerId)));

    return {
      pipeline: { id: pipeline.id, name: pipeline.name },
      pipelines: active.map((p) => ({ id: p.id, name: p.name })),
      today: await tenantToday(tx, ctx),
      columns: stages.map((s) => {
        const mine = sums.filter((r) => r.stageId === s.id);
        return {
          ...s,
          count: mine.reduce((n, r) => n + r.count, 0),
          totals: mine.map((r) => ({ currency: r.currency, amount: BigInt(r.amount) })),
          cards: cards
            .filter((c) => c.stageId === s.id)
            .map((c) => ({
              ...c,
              companyName: (c.companyId && companyNameOf.get(c.companyId)) || null,
              canChange: mayChange(c.ownerId),
            })),
        };
      }),
    };
  },
});
