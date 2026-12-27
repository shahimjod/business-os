import { isDeepStrictEqual } from "node:util";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { companies, people, recordMerges } from "@orbit/db";
import { actorFor, can, ConflictError, defineQuery, NotFoundError, type AppTx, type AuditEntry, type RequestContext, type Scope } from "@orbit/core";
import { z } from "zod";
import {
  DIRECTORY_COMPANY_MERGE_UNDONE,
  DIRECTORY_COMPANY_MERGED,
  DIRECTORY_PERSON_MERGE_UNDONE,
  DIRECTORY_PERSON_MERGED,
  type DirectoryMergeEvent,
} from "./events";
import { readableCompanyNames, readablePersonNames, visible } from "./read";
import { CUSTOM_FIELDS_MAX, idInput } from "./schemas";

const GROUPS_MAX = 50;
const RECORDS_PER_GROUP = 20;

/** `count` may be more than the records shown (at most 20, oldest first). */
export type DuplicateGroup<T> = { match: "domain" | "email" | "name"; count: number; records: T[] };

/**
 * Active records in the caller's scope that share `strong` or, weaker, the name; at most 50 groups, strong ones first.
 * A name group whose records all share one strong value is the strong group again, so it is left out.
 */
async function duplicateIds(tx: AppTx, ctx: RequestContext, scope: Scope, table: typeof companies | typeof people, strong: AnyPgColumn) {
  const t = table as typeof companies; // same shared columns; see lifecycle()
  const groups = (key: AnyPgColumn, limit: number, having?: SQL) =>
    tx
      .select({ count: count(), ids: sql<string[]>`(array_agg(${t.id} order by ${t.createdAt}, ${t.id}))[1:${sql.raw(String(RECORDS_PER_GROUP))}]` })
      .from(t)
      .where(and(isNull(t.archivedAt), isNotNull(key), visible(ctx, scope, t.ownerId)))
      .groupBy(key)
      .having(and(sql`count(*) > 1`, having))
      .orderBy(asc(key))
      .limit(limit);
  const byStrong = await groups(strong, GROUPS_MAX + 1);
  const byName = await groups(t.nameKey, GROUPS_MAX + 1 - byStrong.length, sql`not (count(distinct ${strong}) = 1 and count(${strong}) = count(*))`);
  const all = [...byStrong.map((g) => ({ ...g, strong: true })), ...byName.map((g) => ({ ...g, strong: false }))];
  return { groups: all.slice(0, GROUPS_MAX), truncated: all.length > GROUPS_MAX };
}

/** The ids of each group replaced by their rows. */
const withRecords = <T extends { id: string }>(
  found: Awaited<ReturnType<typeof duplicateIds>>,
  strongMatch: "domain" | "email",
  rows: T[],
): { groups: DuplicateGroup<T>[]; truncated: boolean } => {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    groups: found.groups.map((g) => ({ match: g.strong ? strongMatch : "name", count: g.count, records: g.ids.flatMap((id) => byId.get(id) ?? []) })),
    truncated: found.truncated,
  };
};

export const findDuplicateCompanies = defineQuery({
  name: "directory.findDuplicateCompanies",
  permission: "directory.company.read",
  input: z.strictObject({}),
  run: async ({ tx, ctx, scope }) => {
    const found = await duplicateIds(tx, ctx, scope, companies, companies.domain);
    const rows = await tx
      .select({ id: companies.id, name: companies.name, domain: companies.domain, ownerId: companies.ownerId, createdAt: companies.createdAt })
      .from(companies)
      .where(inArray(companies.id, found.groups.flatMap((g) => g.ids)));
    return withRecords(found, "domain", rows);
  },
});

export const findDuplicatePeople = defineQuery({
  name: "directory.findDuplicatePeople",
  permission: "directory.person.read",
  input: z.strictObject({}),
  run: async ({ tx, ctx, scope }) => {
    const found = await duplicateIds(tx, ctx, scope, people, people.email);
    const rows = await tx
      .select({
        id: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        email: people.email,
        companyId: people.companyId,
        ownerId: people.ownerId,
        createdAt: people.createdAt,
      })
      .from(people)
      .where(inArray(people.id, found.groups.flatMap((g) => g.ids)));
    const names = await readableCompanyNames(tx, ctx, rows.flatMap((p) => (p.companyId ? [p.companyId] : [])));
    return withRecords(found, "email", rows.map(({ companyId, ...p }) => ({ ...p, companyName: (companyId && names.get(companyId)) || null })));
  },
});

// ---------- merge ----------

export type MergeKind = "company" | "person";
export type MergePair = { keptId: string; mergedId: string };
type Moved = typeof recordMerges.$inferSelect["moved"];
type Filled = typeof recordMerges.$inferSelect["filled"];
type Effects = {
  audit: (e: AuditEntry) => void;
  auditMany: (es: AuditEntry[]) => void;
  emit: (type: string, payload: unknown) => void;
};
/** The columns both kinds share, plus the kind's own ones by name. */
type Row = typeof companies.$inferSelect & Record<string, unknown>;

const actor = actorFor("directory");
const TABLES = { company: companies, person: people } as const;
const tableOf = (kind: MergeKind) => TABLES[kind] as typeof companies; // same shared columns; see lifecycle()

/** What a merge may fill. Names are required, so never empty; the owner of the kept record stays. */
const FILLABLE = {
  company: ["domain", "website", "phone", "industry", "address"],
  person: ["lastName", "email", "phone", "jobTitle", "companyId"],
} as const;
const CUSTOM = "customFields.";

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (typeof v === "object" && Object.keys(v).length === 0);
/** Own properties only: a custom field may be called "constructor". */
const own = (o: Record<string, unknown>, key: string): unknown => (Object.hasOwn(o, key) ? o[key] : undefined);

/** Those of ids that are now merged into another record. */
export async function mergedAmong(tx: AppTx, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await tx.select({ id: recordMerges.mergedId }).from(recordMerges).where(and(inArray(recordMerges.mergedId, ids), isNull(recordMerges.undoneAt)));
  return new Set(rows.map((r) => r.id));
}

/**
 * Before a link to these records is written: locks them in id order as the foreign key check does (FOR KEY SHARE), so a running merge
 * finishes first and a later one waits for the link. Returns the ids that are not merged into another record.
 * A second statement, because the first one's snapshot is older than the merge it waited for.
 */
export async function lockLinkable(tx: AppTx, kind: MergeKind, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const t = tableOf(kind);
  const rows = await tx.select({ id: t.id }).from(t).where(inArray(t.id, ids)).orderBy(t.id).for("key share");
  const gone = await mergedAmong(tx, rows.map((r) => r.id));
  return new Set(rows.flatMap((r) => (gone.has(r.id) ? [] : [r.id])));
}

/**
 * Both records, locked in id order. FOR UPDATE, so that a new foreign key link (FOR KEY SHARE) to either waits.
 * Missing, another tenant's and unreadable ids give the same error.
 */
async function lockPair(tx: AppTx, ctx: RequestContext, kind: MergeKind, pair: MergePair): Promise<{ kept: Row; merged: Row }> {
  const t = tableOf(kind);
  const scope = can(ctx.grants, `directory.${kind}.read`);
  const rows = scope
    ? await tx.select().from(t).where(and(inArray(t.id, [pair.keptId, pair.mergedId]), visible(ctx, scope, t.ownerId))).orderBy(t.id).for("update")
    : [];
  const kept = rows.find((r) => r.id === pair.keptId);
  const merged = rows.find((r) => r.id === pair.mergedId);
  if (!kept || !merged) throw new NotFoundError(kind);
  return { kept, merged };
}

async function write(tx: AppTx, kind: MergeKind, id: string, set: Record<string, unknown>): Promise<Row> {
  const t = tableOf(kind);
  const [row] = await tx.update(t).set({ ...set, updatedAt: new Date() }).where(eq(t.id, id)).returning();
  return row!;
}

/** One array parameter, so any number of ids fits in a statement. */
export const idAmong = (column: AnyPgColumn, ids: string[]): SQL => sql`${column} = any(${sql.param(ids)}::uuid[])`;

/** The people of one company (undo: those among `only`) to another. Locked in id order first, as the bulk actions do. */
async function movePeople(tx: AppTx, fx: Effects, fromId: string, toId: string, only?: string[]): Promise<string[]> {
  const where = and(eq(people.companyId, fromId), only && idAmong(people.id, only));
  await tx.select({ id: people.id }).from(people).where(where).orderBy(people.id).for("no key update");
  const rows = await tx.update(people).set({ companyId: toId, updatedAt: sql`now()` }).where(where).returning({ id: people.id });
  fx.auditMany(rows.map((r) => ({ action: "person.updated", entityType: "person", entityId: r.id, before: { companyId: fromId }, after: { companyId: toId } })));
  return rows.map((r) => r.id);
}

/** The empty fields of `kept` that `merged` has a value for, and the update that sets them. */
function fill(kind: MergeKind, kept: Row, merged: Row): { filled: Filled; set: Record<string, unknown> } {
  const filled: Filled = {};
  const set: Record<string, unknown> = {};
  for (const key of FILLABLE[kind]) {
    if (!isEmpty(kept[key]) || isEmpty(merged[key])) continue;
    filled[key] = { old: kept[key], new: merged[key] };
    set[key] = merged[key];
  }
  // Copied as stored, not validated again: values of archived fields and options move too.
  const custom = Object.entries(merged.customFields).filter(([key, v]) => !isEmpty(v) && isEmpty(own(kept.customFields, key)));
  if (custom.length) {
    for (const [key, v] of custom) filled[CUSTOM + key] = { old: null, new: v };
    set.customFields = { ...kept.customFields, ...Object.fromEntries(custom) };
    if (JSON.stringify(set.customFields).length > CUSTOM_FIELDS_MAX) throw new ConflictError("custom_fields_too_long");
  }
  return { filled, set };
}

/**
 * Merges one record into another inside the caller's transaction: locks both, fills, moves people, lets `moveLinked` move the links of
 * the caller's module (lock order: records, people, deals, activities), archives the merged record and stores what undo needs.
 * The caller owns the transaction and must have checked every permission; only the read scope is checked here.
 */
export async function mergeRecords(
  tx: AppTx,
  ctx: RequestContext,
  fx: Effects,
  kind: MergeKind,
  pair: MergePair,
  moveLinked: () => Promise<Omit<Moved, "people">>,
): Promise<{ filled: string[]; moved: Moved }> {
  const { kept, merged } = await lockPair(tx, ctx, kind, pair);
  if ((await mergedAmong(tx, [kept.id, merged.id])).size) throw new ConflictError("merged");
  if (kept.archivedAt || merged.archivedAt) throw new ConflictError("archived");

  const { filled, set } = fill(kind, kept, merged);
  const keptAfter = Object.keys(set).length ? await write(tx, kind, kept.id, set) : kept;
  const movedPeople = kind === "company" ? await movePeople(tx, fx, merged.id, kept.id) : [];
  const moved = { people: movedPeople, ...(await moveLinked()) };
  const mergedAfter = await write(tx, kind, merged.id, { archivedAt: new Date() });
  await tx.insert(recordMerges).values({ tenantId: ctx.tenantId, kind, keptId: kept.id, mergedId: merged.id, mergedBy: actor(ctx), moved, filled });

  const entry = { action: `${kind}.merged`, entityType: kind };
  fx.audit({ ...entry, entityId: kept.id, before: kept, after: { ...keptAfter, mergedFrom: merged.id } });
  fx.audit({ ...entry, entityId: merged.id, before: merged, after: { ...mergedAfter, mergedInto: kept.id } });
  fx.emit(kind === "company" ? DIRECTORY_COMPANY_MERGED : DIRECTORY_PERSON_MERGED, { tenantId: ctx.tenantId, ...pair } satisfies DirectoryMergeEvent);
  return { filled: Object.keys(filled), moved };
}

/** The update that empties the filled fields again, except those that were changed after the merge. */
function revert(kept: Row, filled: Filled): { reverted: string[]; set: Record<string, unknown> } {
  const custom = { ...kept.customFields };
  const set: Record<string, unknown> = {};
  const reverted: string[] = [];
  for (const [name, { old, new: value }] of Object.entries(filled)) {
    const key = name.startsWith(CUSTOM) ? name.slice(CUSTOM.length) : null;
    if (!isDeepStrictEqual(key === null ? kept[name] : own(custom, key), value)) continue;
    reverted.push(name);
    if (key === null) set[name] = old;
    else delete custom[key];
  }
  if (Object.keys(custom).length !== Object.keys(kept.customFields).length) set.customFields = custom;
  return { reverted, set };
}

/**
 * The company this person would have now without the company merges after `mergeId`: those that moved the person here, walked back from
 * the newest. A company that a user set was not reached by such a move, so the walk stops there.
 * Ids are time ordered and made while the person is locked, unlike created_at (the start of the transaction).
 */
async function companyBeforeMerges(tx: AppTx, person: Row, mergeId: string): Promise<unknown> {
  const later = await tx
    .select({ from: recordMerges.mergedId, to: recordMerges.keptId })
    .from(recordMerges)
    .where(
      and(eq(recordMerges.kind, "company"), isNull(recordMerges.undoneAt), gt(recordMerges.id, mergeId), sql`${recordMerges.moved}->'people' ? ${person.id}`),
    )
    .orderBy(desc(recordMerges.id));
  return later.reduce<unknown>((at, m) => (at === m.to ? m.from : at), person.companyId);
}

/**
 * The ids that undoing this merge may move back. A record that a later merge into the same kept record moved as well had left in between
 * (a user linked it elsewhere), so it now belongs to that later merge. Ids are time ordered, see companyBeforeMerges.
 */
async function stillOwn(tx: AppTx, stored: typeof recordMerges.$inferSelect): Promise<Moved> {
  const later = await tx
    .select({ moved: recordMerges.moved })
    .from(recordMerges)
    .where(and(eq(recordMerges.kind, stored.kind), eq(recordMerges.keptId, stored.keptId), isNull(recordMerges.undoneAt), gt(recordMerges.id, stored.id)));
  const rest = (key: keyof Moved) => {
    const taken = new Set(later.flatMap((m) => m.moved[key]));
    return stored.moved[key].filter((id) => !taken.has(id));
  };
  return { people: rest("people"), deals: rest("deals"), activities: rest("activities") };
}

/**
 * Undoes the merge of this pair, with the same contract as mergeRecords. Only links that still point to the kept record move back;
 * `moveLinkedBack` gets the ids that may move.
 */
export async function undoMergeRecords(
  tx: AppTx,
  ctx: RequestContext,
  fx: Effects,
  kind: MergeKind,
  pair: MergePair,
  moveLinkedBack: (moved: Moved) => Promise<Omit<Moved, "people">>,
): Promise<{ reverted: string[]; moved: Moved }> {
  const { kept, merged } = await lockPair(tx, ctx, kind, pair);
  // The record locks also serialize this row: every merge, undo and restore of the merged record takes them first.
  const [stored] = await tx
    .select()
    .from(recordMerges)
    .where(and(eq(recordMerges.mergedId, merged.id), eq(recordMerges.keptId, kept.id), isNull(recordMerges.undoneAt)));
  if (!stored) throw new ConflictError("not_merged");
  if ((await mergedAmong(tx, [kept.id])).size) throw new ConflictError("kept_record_merged");

  // A merge of the filled company moved the kept person along: that is no edit, so the field still counts as filled.
  const compared = stored.filled.companyId ? { ...kept, companyId: await companyBeforeMerges(tx, kept, stored.id) } : kept;
  const { reverted, set } = revert(compared, stored.filled);
  const keptAfter = Object.keys(set).length ? await write(tx, kind, kept.id, set) : kept;
  const ids = await stillOwn(tx, stored);
  const movedPeople = await movePeople(tx, fx, kept.id, merged.id, ids.people);
  const moved = { people: movedPeople, ...(await moveLinkedBack(ids)) };
  const mergedAfter = await write(tx, kind, merged.id, { archivedAt: null });
  await tx.update(recordMerges).set({ undoneAt: new Date() }).where(eq(recordMerges.id, stored.id));

  const entry = { action: `${kind}.merge_undone`, entityType: kind };
  fx.audit({ ...entry, entityId: kept.id, before: { ...kept, mergedFrom: merged.id }, after: { ...keptAfter, mergedFrom: null } });
  fx.audit({ ...entry, entityId: merged.id, before: { ...merged, mergedInto: kept.id }, after: { ...mergedAfter, mergedInto: null } });
  fx.emit(kind === "company" ? DIRECTORY_COMPANY_MERGE_UNDONE : DIRECTORY_PERSON_MERGE_UNDONE, { tenantId: ctx.tenantId, ...pair } satisfies DirectoryMergeEvent);
  return { reverted, moved };
}

/** `kept` is null when the caller may not read the kept record. */
export type MergeInfo = { mergedAt: Date; kept: { id: string; name: string } | null };

const mergeInfo = (kind: MergeKind) =>
  defineQuery({
    name: `directory.getMerge.${kind}`,
    permission: `directory.${kind}.read`,
    input: idInput,
    run: async ({ tx, ctx, input, scope }): Promise<MergeInfo | null> => {
      const t = tableOf(kind);
      const [record] = await tx.select({ id: t.id }).from(t).where(and(eq(t.id, input.id), visible(ctx, scope, t.ownerId)));
      if (!record) throw new NotFoundError(kind);
      const [m] = await tx
        .select({ keptId: recordMerges.keptId, mergedAt: recordMerges.createdAt })
        .from(recordMerges)
        .where(and(eq(recordMerges.mergedId, record.id), isNull(recordMerges.undoneAt)));
      if (!m) return null;
      const name = (await (kind === "company" ? readableCompanyNames : readablePersonNames)(tx, ctx, [m.keptId])).get(m.keptId);
      return { mergedAt: m.mergedAt, kept: name === undefined ? null : { id: m.keptId, name } };
    },
  });

/** Where a merged record went, or null when the record is not merged. */
export const getCompanyMerge = mergeInfo("company");
export const getPersonMerge = mergeInfo("person");
