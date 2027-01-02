import { and, asc, desc, eq, ilike, isNull, sql, type SQL } from "drizzle-orm";
import { deals, pipelines, pipelineStages, tenantCurrencies, tenants } from "@orbit/db";
import {
  can,
  ConflictError,
  consumeUsage,
  decodeListCursor,
  defined,
  defineMutation,
  defineQuery,
  encodeListCursor,
  ForbiddenError,
  likePattern,
  NotFoundError,
  scopeOwnerIds,
  searchIdsFilter,
  type AppTx,
  type AuditEntry,
  type RequestContext,
  type Scope,
} from "@orbit/core";
import { resolveCustomFields } from "@orbit/core/custom-fields";
import { assertReadable, CUSTOM_FIELDS_MAX, readableCompanyNames, readablePersonNames, visible } from "@orbit/module-directory/service";
import { z } from "zod";
import {
  closeDealInput,
  createDealInput,
  dealIdInput,
  listDealsInput,
  moveStageInput,
  updateDealInput,
} from "./deal-schemas";
import {
  CRM_DEAL_ARCHIVED,
  CRM_DEAL_CREATED,
  CRM_DEAL_LOST,
  CRM_DEAL_RESTORED,
  CRM_DEAL_STAGE_CHANGED,
  CRM_DEAL_UPDATED,
  CRM_DEAL_WON,
  type CrmDealClosed,
  type CrmDealEvent,
  type CrmDealStageChanged,
} from "./events";
import { actor, assertActiveMember, dealCustomFilters, ensureDefaultPipeline, invalid, lockActiveMember, notActiveMember, ownerRuleViolation, tenantToday } from "./internal";
import { loadStages, type PipelineView, type StageKind, type StageView } from "./pipelines-read";
import { dealViewQuery, type DealViewQuery } from "./view-schema";

export * from "./deal-schemas";
export * from "./view-schema";

export type Deal = typeof deals.$inferSelect;
export type DealRow = Deal & { stageName: string; stageKind: StageKind; companyName: string | null; personName: string | null; canChange: boolean };
/** `companyHidden`: a company is linked that the caller cannot read, so companyId is null. `today` is the tenant's date. */
export type DealDetail = Deal & { pipeline: PipelineView; stage: StageView; companyName: string | null; companyHidden: boolean; personName: string | null; canChange: boolean; today: string };

type Effects = { emit: (type: string, payload: unknown) => void; audit: (e: AuditEntry) => void };

const scoped = (ctx: RequestContext, scope: Scope) => visible(ctx, scope, deals.ownerId);


/** May update this deal's fields: active, and the crm.deal.update scope covers its owner. */
function mayChange(ctx: RequestContext, d: Pick<Deal, "ownerId" | "archivedAt">): boolean {
  const s = can(ctx.grants, "crm.deal.update");
  return !d.archivedAt && !!s && (s === "all" || d.ownerId === ctx.userId || (s === "team" && ctx.teamUserIds.includes(d.ownerId)));
}

/** Deal under the caller's scope, optionally locked. Out of scope looks the same as missing. */
async function loadDeal(tx: AppTx, ctx: RequestContext, scope: Scope, id: string, lock = false): Promise<Deal> {
  const q = tx.select().from(deals).where(and(eq(deals.id, id), scoped(ctx, scope)));
  const [row] = lock ? await q.for("update") : await q;
  if (!row) throw new NotFoundError("deal");
  return row;
}

async function writeDeal(tx: AppTx, id: string, set: Partial<Deal>): Promise<Deal> {
  const [row] = await tx
    .update(deals)
    .set({ ...set, updatedAt: new Date() })
    .where(eq(deals.id, id))
    .returning();
  return row!;
}

/** The currency (default: tenant base currency) must be enabled for the tenant. */
async function resolveCurrency(tx: AppTx, ctx: RequestContext, code: string | undefined): Promise<string> {
  // tenants has no RLS: always filter by id.
  const c = code ?? (await tx.select({ base: tenants.baseCurrency }).from(tenants).where(eq(tenants.id, ctx.tenantId)))[0]?.base;
  const [ok] = c
    ? await tx.select({ code: tenantCurrencies.code }).from(tenantCurrencies).where(and(eq(tenantCurrencies.code, c), eq(tenantCurrencies.enabled, true)))
    : [];
  if (!ok) throw invalid("currency", "currency not enabled for this organization");
  return ok.code;
}

async function assertLinks(tx: AppTx, ctx: RequestContext, l: { companyId?: string | null | undefined; personId?: string | null | undefined }) {
  if (l.companyId) await assertReadable(tx, ctx, "company", l.companyId);
  if (l.personId) await assertReadable(tx, ctx, "person", l.personId);
}

/** Explicit active pipeline; else the default one; else (no default, e.g. a non-default "Sales" blocked the seed) the first active by position. */
async function resolvePipeline(tx: AppTx, ctx: RequestContext, pipelineId: string | undefined): Promise<string> {
  if (!pipelineId) await ensureDefaultPipeline(tx, ctx);
  const [p] = await tx
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(and(isNull(pipelines.archivedAt), pipelineId ? eq(pipelines.id, pipelineId) : undefined))
    .orderBy(desc(pipelines.isDefault), asc(pipelines.position), asc(pipelines.id))
    .limit(1);
  if (!p) throw invalid("pipelineId", pipelineId ? "unknown pipeline" : "no active pipeline");
  return p.id;
}

/**
 * The target stage, active and in an active pipeline, locked FOR SHARE so it cannot be archived until this transaction ends.
 * Lock order is pipeline, then stage: the same as pipeline/stage archive (FOR UPDATE), so the two cannot deadlock.
 * `by.kind` picks the first active stage of that kind by position.
 */
async function lockStage(tx: AppTx, pipelineId: string, by: { id: string } | { kind: StageKind }): Promise<StageView | undefined> {
  const [p] = await tx
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(and(eq(pipelines.id, pipelineId), isNull(pipelines.archivedAt)))
    .for("share");
  if (!p) return undefined;
  const [stage] = await tx
    .select({
      id: pipelineStages.id,
      name: pipelineStages.name,
      position: pipelineStages.position,
      probabilityBps: pipelineStages.probabilityBps,
      kind: pipelineStages.kind,
    })
    .from(pipelineStages)
    .where(
      and(
        eq(pipelineStages.pipelineId, pipelineId),
        isNull(pipelineStages.archivedAt),
        "id" in by ? eq(pipelineStages.id, by.id) : eq(pipelineStages.kind, by.kind),
      ),
    )
    .orderBy(asc(pipelineStages.position), asc(pipelineStages.id))
    .limit(1)
    .for("share");
  return stage;
}

const closedFields = (kind: StageKind, before?: Pick<Deal, "status" | "closedAt">, lostReason?: string) => ({
  status: kind,
  closedAt: kind === "open" ? null : before && before.status === kind ? before.closedAt : new Date(),
  lostReason: kind === "lost" ? lostReason || null : null, // "" means the reason was erased
});

/**
 * The one stage transition (move, won, lost). `before` is locked, in scope, active and not stale (lockForTransition).
 * Same stage returns `before` unchanged; otherwise status, closedAt and lostReason always follow the stage kind.
 */
async function applyStage(
  tx: AppTx,
  ctx: RequestContext,
  fx: Effects,
  before: Deal,
  toStage: StageView,
  lostReason: string | undefined,
): Promise<Deal> {
  if (before.stageId === toStage.id) return before;
  const after = await writeDeal(tx, before.id, { stageId: toStage.id, ...closedFields(toStage.kind, before, lostReason ?? before.lostReason ?? undefined) });
  const becameClosed = toStage.kind !== "open" && before.status !== toStage.kind;
  fx.audit({ action: becameClosed ? `deal.${toStage.kind}` : "deal.stage_changed", entityType: "deal", entityId: before.id, before, after });
  fx.emit(CRM_DEAL_STAGE_CHANGED, {
    tenantId: ctx.tenantId,
    dealId: before.id,
    pipelineId: before.pipelineId,
    fromStageId: before.stageId,
    toStageId: toStage.id,
  } satisfies CrmDealStageChanged);
  if (becameClosed) {
    fx.emit(toStage.kind === "won" ? CRM_DEAL_WON : CRM_DEAL_LOST, {
      tenantId: ctx.tenantId,
      dealId: before.id,
      amount: after.amount.toString(),
      currency: after.currency,
    } satisfies CrmDealClosed);
  }
  return after;
}

/** Locks the deal and runs the archived / stale checks shared by move, won and lost. */
async function lockForTransition(tx: AppTx, ctx: RequestContext, scope: Scope, id: string, expectedStageId: string): Promise<Deal> {
  const before = await loadDeal(tx, ctx, scope, id, true);
  if (before.archivedAt) throw new ConflictError("deal_archived");
  if (before.stageId !== expectedStageId) throw new ConflictError("stage_changed");
  return before;
}

// ---------- reads ----------

/** Links the caller cannot read come back as null: no raw ids of out-of-scope companies/people. */
const hideUnreadable = (d: Pick<Deal, "companyId" | "personId">, companies: Map<string, string>, persons: Map<string, string>) => ({
  companyId: d.companyId && companies.has(d.companyId) ? d.companyId : null,
  personId: d.personId && persons.has(d.personId) ? d.personId : null,
});

/** Keyset page over (name_key | created_at, id), as directory listPage. Filters only narrow the read scope. `indexed` as in directory companyList. */
const dealList = (indexed: boolean) => defineQuery({
  name: "crm.deal.list",
  permission: "crm.deal.read",
  input: listDealsInput,
  run: async ({ tx, ctx, input, scope }): Promise<{ items: DealRow[]; nextCursor: string | null; today: string }> => {
    // As nothing found: else a caller who knows the id of an unreadable company would learn which deals belong to it.
    const companyReadable = !input.company || (await readableCompanyNames(tx, ctx, [input.company])).has(input.company);
    const after = input.cursor ? decodeListCursor(input.cursor, input.sort, input.dir) : undefined;
    const byName = input.sort === "name";
    const key = byName ? deals.nameKey : deals.createdAt;
    // Full microsecond precision: a millisecond Date would skip rows within the same millisecond.
    const keyText = byName ? sql<string>`${deals.nameKey}` : sql<string>`to_char(${deals.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
    const order = input.dir === "asc" ? asc : desc;
    const q = input.q ? likePattern(input.q) : undefined;
    const filters: Array<SQL | undefined> = [
      scoped(ctx, scope),
      input.owner === "any" ? undefined : scoped(ctx, input.owner === "me" ? "own" : "team"),
      input.archived ? undefined : isNull(deals.archivedAt),
      input.status === "any" ? undefined : eq(deals.status, input.status),
      input.pipeline ? eq(deals.pipelineId, input.pipeline) : undefined,
      input.stage ? eq(deals.stageId, input.stage) : undefined,
      input.company ? eq(deals.companyId, input.company) : undefined,
      companyReadable ? undefined : sql`false`,
      q ? ilike(deals.name, q) : undefined,
      indexed && q ? await searchIdsFilter(tx, "search_deal_ids", deals.id, q, scopeOwnerIds(ctx, scope)) : undefined,
      ...(await dealCustomFilters(tx, input.cf)),
      after
        ? sql`(${key}, ${deals.id}) ${sql.raw(input.dir === "asc" ? ">" : "<")} (${byName ? sql`${after[0]}` : sql`${after[0]}::timestamptz`}, ${after[1]}::uuid)`
        : undefined,
    ];
    const rows = await tx
      .select({ row: deals, stageName: pipelineStages.name, stageKind: pipelineStages.kind, k: keyText })
      .from(deals)
      .innerJoin(pipelineStages, eq(pipelineStages.id, deals.stageId))
      .where(and(...filters))
      .orderBy(order(key), order(deals.id))
      .limit(input.limit + 1);
    const page = rows.slice(0, input.limit);
    const names = await readableCompanyNames(tx, ctx, page.flatMap((r) => (r.row.companyId ? [r.row.companyId] : [])));
    const persons = await readablePersonNames(tx, ctx, page.flatMap((r) => (r.row.personId ? [r.row.personId] : [])));
    const last = page.at(-1);
    return {
      items: page.map((r) => ({
        ...r.row,
        ...hideUnreadable(r.row, names, persons),
        stageName: r.stageName,
        stageKind: r.stageKind,
        companyName: (r.row.companyId && names.get(r.row.companyId)) || null,
        personName: (r.row.personId && persons.get(r.row.personId)) || null,
        canChange: mayChange(ctx, r.row),
      })),
      nextCursor: rows.length > input.limit && last ? encodeListCursor(input.sort, input.dir, last.k, last.row.id) : null,
      today: await tenantToday(tx, ctx),
    };
  },
});

export const listDeals = dealList(false);
/** Ctrl+K only: listDeals, narrowed first by the trigram index. */
export const searchDeals = dealList(true);

export const getDeal = defineQuery({
  name: "crm.deal.get",
  permission: "crm.deal.read",
  input: dealIdInput,
  run: async ({ tx, ctx, input, scope }): Promise<DealDetail> => {
    const d = await loadDeal(tx, ctx, scope, input.id);
    const [p] = await tx.select({ id: pipelines.id, name: pipelines.name, isDefault: pipelines.isDefault }).from(pipelines).where(eq(pipelines.id, d.pipelineId));
    // The deal's own stage may be archived, so it is read directly rather than from the active list.
    const [stage] = await tx
      .select({
        id: pipelineStages.id,
        name: pipelineStages.name,
        position: pipelineStages.position,
        probabilityBps: pipelineStages.probabilityBps,
        kind: pipelineStages.kind,
      })
      .from(pipelineStages)
      .where(eq(pipelineStages.id, d.stageId));
    const companies = d.companyId ? await readableCompanyNames(tx, ctx, [d.companyId]) : new Map<string, string>();
    const persons = d.personId ? await readablePersonNames(tx, ctx, [d.personId]) : new Map<string, string>();
    return {
      ...d,
      ...hideUnreadable(d, companies, persons),
      pipeline: { ...p!, stages: await loadStages(tx, d.pipelineId) },
      stage: stage!,
      companyName: (d.companyId && companies.get(d.companyId)) || null,
      companyHidden: !!d.companyId && !companies.has(d.companyId),
      personName: (d.personId && persons.get(d.personId)) || null,
      canChange: mayChange(ctx, d),
      today: await tenantToday(tx, ctx),
    };
  },
});

// ---------- export ----------

/** The Directory's export limits (its csv entry point is closed to modules); the web export test keeps the two equal. */
export const DEAL_EXPORT_LIMITS = { maxExportRows: 10_000, exportsPerHour: 20 } as const;

/** Call before an export reads anything. Same counter as companies and people: the limit is per user, over all lists. */
export const countDealExport = defineMutation({
  name: "crm.deal.countExport",
  permission: "crm.deal.read",
  input: z.strictObject({}),
  run: ({ tx, ctx }): Promise<void> => consumeUsage(tx, ctx, "directory.export", 1, DEAL_EXPORT_LIMITS.exportsPerHour),
});

export const recordDealExport: (ctx: RequestContext, input: { count: number; view: DealViewQuery }) => Promise<void> = defineMutation({
  name: "crm.deal.recordExport",
  permission: "crm.deal.read",
  input: z.object({ count: z.number().int().min(0).max(DEAL_EXPORT_LIMITS.maxExportRows), view: dealViewQuery }),
  run: async ({ ctx, input, audit }) => {
    audit({ action: "deal.exported", entityType: "tenant", entityId: ctx.tenantId, after: { count: input.count, view: input.view } });
  },
});

// ---------- writes ----------

export const createDeal = defineMutation({
  name: "crm.deal.create",
  permission: "crm.deal.create",
  input: createDealInput,
  run: async ({ tx, ctx, input, emit, audit }): Promise<Deal> => {
    const ownerId = actor(ctx);
    await assertActiveMember(tx, ownerId);
    const currency = await resolveCurrency(tx, ctx, input.currency);
    await assertLinks(tx, ctx, input);
    const pipelineId = await resolvePipeline(tx, ctx, input.pipelineId);
    const stage = await lockStage(tx, pipelineId, input.stageId ? { id: input.stageId } : { kind: "open" });
    if (!stage) throw invalid("stageId", input.stageId ? "unknown stage" : "pipeline has no open stage");
    const customFields = await resolveCustomFields(tx, "deal", CUSTOM_FIELDS_MAX, input.customFields);
    const [row] = await tx
      .insert(deals)
      .values({
        tenantId: ctx.tenantId,
        ownerId,
        name: input.name,
        amount: input.amount,
        currency,
        pipelineId,
        stageId: stage.id,
        companyId: input.companyId ?? null,
        personId: input.personId ?? null,
        expectedCloseDate: input.expectedCloseDate ?? null,
        ...closedFields(stage.kind),
        customFields,
      })
      .returning();
    audit({ action: "deal.created", entityType: "deal", entityId: row!.id, after: row });
    emit(CRM_DEAL_CREATED, { tenantId: ctx.tenantId, dealId: row!.id } satisfies CrmDealEvent);
    return row!;
  },
});

/** Fields and owner only; never stage or status (those go through applyStage). */
export const updateDeal = defineMutation({
  name: "crm.deal.update",
  permission: "crm.deal.update",
  input: updateDealInput,
  run: async ({ tx, ctx, input, scope, emit, audit }): Promise<Deal> => {
    const { id, ...rest } = input;
    // Membership before the deal: removeMember's lock order. Judged below, only if the owner really changes.
    const newOwnerActive = input.ownerId !== undefined && (await lockActiveMember(tx, input.ownerId));
    const before = await loadDeal(tx, ctx, scope, id, true);
    if (before.archivedAt) throw new ConflictError("deal_archived");
    const patch = defined(rest);
    // Unchanged owner/links are not re-checked: a narrower-scope caller may save a deal someone else linked.
    if (patch.ownerId === before.ownerId) delete patch.ownerId;
    if (patch.companyId === before.companyId) delete patch.companyId;
    if (patch.personId === before.personId) delete patch.personId;
    // The form sends it with every amount; unchanged, it must not be re-checked (it may be disabled by now).
    if (patch.currency === before.currency) delete patch.currency;
    const changed = Object.keys(patch);
    if (!changed.length) return before;
    if (patch.ownerId !== undefined) {
      const violation = ownerRuleViolation(ctx, scope, patch.ownerId, "crm.deal.update");
      if (violation) throw new ForbiddenError(violation);
      if (!newOwnerActive) throw notActiveMember();
    }
    if (patch.currency !== undefined) patch.currency = await resolveCurrency(tx, ctx, patch.currency);
    await assertLinks(tx, ctx, patch);
    if (patch.customFields !== undefined) {
      patch.customFields = await resolveCustomFields(tx, "deal", CUSTOM_FIELDS_MAX, patch.customFields, before.customFields as Record<string, unknown>);
    }
    const after = await writeDeal(tx, id, patch);
    audit({ action: patch.ownerId !== undefined && changed.length === 1 ? "deal.owner_changed" : "deal.updated", entityType: "deal", entityId: id, before, after });
    emit(CRM_DEAL_UPDATED, { tenantId: ctx.tenantId, dealId: id, changed } satisfies CrmDealEvent);
    return after;
  },
});

export const moveDealStage = defineMutation({
  name: "crm.deal.moveStage",
  permission: "crm.deal.update",
  input: moveStageInput,
  run: async ({ tx, ctx, input, scope, ...fx }): Promise<Deal> => {
    const before = await lockForTransition(tx, ctx, scope, input.id, input.expectedStageId);
    const toStage = await lockStage(tx, before.pipelineId, { id: input.toStageId });
    if (!toStage) throw invalid("toStageId", "unknown stage");
    return applyStage(tx, ctx, fx, before, toStage, input.lostReason);
  },
});

const closeDeal = (kind: "won" | "lost") =>
  defineMutation({
    name: `crm.deal.mark${kind === "won" ? "Won" : "Lost"}`,
    permission: "crm.deal.update",
    input: closeDealInput,
    run: async ({ tx, ctx, input, scope, ...fx }): Promise<Deal> => {
      const before = await lockForTransition(tx, ctx, scope, input.id, input.expectedStageId);
      // First active stage of that kind by position; the pipeline invariants keep at least one.
      const toStage = await lockStage(tx, before.pipelineId, { kind });
      if (!toStage) throw new ConflictError(`no_${kind}_stage`);
      return applyStage(tx, ctx, fx, before, toStage, input.lostReason);
    },
  });

export const markDealWon = closeDeal("won");
export const markDealLost = closeDeal("lost");

const setArchived = (archive: boolean) =>
  defineMutation({
    name: `crm.deal.${archive ? "archive" : "restore"}`,
    permission: "crm.deal.archive",
    input: dealIdInput,
    run: async ({ tx, ctx, input, scope, emit, audit }): Promise<Deal> => {
      const before = await loadDeal(tx, ctx, scope, input.id, true);
      if (archive === !!before.archivedAt) throw new ConflictError(archive ? "archived" : "not_archived");
      // A restored deal must sit in an active stage; FOR SHARE keeps it active until commit.
      if (!archive && !(await lockStage(tx, before.pipelineId, { id: before.stageId }))) throw new ConflictError("stage_archived");
      const after = await writeDeal(tx, before.id, { archivedAt: archive ? new Date() : null });
      audit({ action: `deal.${archive ? "archived" : "restored"}`, entityType: "deal", entityId: before.id, before, after });
      emit(archive ? CRM_DEAL_ARCHIVED : CRM_DEAL_RESTORED, { tenantId: ctx.tenantId, dealId: before.id } satisfies CrmDealEvent);
      return after;
    },
  });

export const archiveDeal = setArchived(true);
export const restoreDeal = setArchived(false);
