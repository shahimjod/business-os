import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { companies, memberships, people } from "@orbit/db";
import {
  actorFor,
  can,
  ConflictError,
  consumeUsage,
  decodeListCursor,
  defined,
  defineMutation,
  defineQuery,
  encodeListCursor,
  ForbiddenError,
  invalid,
  likePattern,
  lockUsage,
  UsageLimitError,
  NotFoundError,
  scopeOwnerIds,
  searchIdsFilter,
  type AppTx,
  type AuditEntry,
  type RequestContext,
  type Scope,
} from "@orbit/core";
import { customFieldConditions, loadFieldDefinitions, resolveCustomFields, type FieldObjectType } from "@orbit/core/custom-fields";
import { z } from "zod";
import {
  DIRECTORY_COMPANY_ARCHIVED,
  DIRECTORY_COMPANY_CREATED,
  DIRECTORY_COMPANY_RESTORED,
  DIRECTORY_COMPANY_UPDATED,
  DIRECTORY_PERSON_ARCHIVED,
  DIRECTORY_PERSON_CREATED,
  DIRECTORY_PERSON_RESTORED,
  DIRECTORY_PERSON_UPDATED,
} from "./events";
import { lockLinkable, mergedAmong } from "./merge";
import { companyFieldConditions, personFieldConditions, readableCompanies, readableCompanyNames, readablePersonNames, visible } from "./read";
import {
  bulkIdsInput,
  bulkSetOwnerInput,
  CUSTOM_FIELDS_MAX,
  createCompanyInput,
  createPersonInput,
  domainFromWebsite,
  idInput,
  listCompaniesInput,
  listPeopleInput,
  setOwnerInput,
  updateCompanyInput,
  updatePersonInput,
} from "./schemas";
import {
  importCompaniesInput,
  importPeopleInput,
  IMPORT_LIMITS,
  type ImportChunkPreview,
  type ImportChunkResult,
  type ImportCompanyRow,
  type ImportPersonRow,
} from "./csv/contract";
import { companyViewQuery, personViewQuery, type CompanyViewQuery, type PersonViewQuery } from "./view-schema";

export {
  findDuplicateCompanies,
  findDuplicatePeople,
  getCompanyMerge,
  getPersonMerge,
  idAmong,
  lockLinkable,
  mergeRecords,
  undoMergeRecords,
  type DuplicateGroup,
  type MergeInfo,
  type MergeKind,
  type MergePair,
} from "./merge";
export { readableCompanyNames, readablePersonNames, visible } from "./read";
export * from "./schemas";
export * from "./view-schema";

export type Company = typeof companies.$inferSelect;
export type Person = typeof people.$inferSelect;

const actor = actorFor("directory");

type Sort = "name" | "created";
type Dir = "asc" | "desc";
const CREATED_SINCE = {
  "7d": sql`now() - interval '7 days'`,
  "30d": sql`now() - interval '30 days'`,
  year: sql`date_trunc('year', now())`,
};

type ListInput = {
  owner: "any" | "me" | "team";
  created: "any" | "7d" | "30d" | "year";
  ids?: string[] | undefined;
  archived: boolean;
  sort: Sort;
  dir: Dir;
  cursor?: string | undefined;
  limit: number;
};

/**
 * One keyset page over (name_key | created_at, id), matching the (tenant_id, key, id) indexes.
 * Filters only narrow `visible(...)`: the owner filter is ANDed with the read scope, never an alternative to it.
 * `canChange`: the row is active, the caller holds directory.<kind>.update and its scope covers the row's owner.
 */
async function listPage<T extends typeof companies | typeof people>(
  tx: AppTx,
  ctx: RequestContext,
  scope: Scope,
  table: T,
  kind: "company" | "person",
  input: ListInput,
  extra: Array<SQL | undefined>,
) {
  const t = table as typeof companies; // same shared columns; see lifecycle()
  const after = input.cursor ? decodeListCursor(input.cursor, input.sort, input.dir) : undefined;
  const byName = input.sort === "name";
  const key = byName ? t.nameKey : t.createdAt;
  // Full microsecond precision (as timeline.ts): a millisecond Date would skip rows within the same millisecond.
  const keyText = byName ? sql<string>`${t.nameKey}` : sql<string>`to_char(${t.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
  const order = input.dir === "asc" ? asc : desc;
  const rows = await tx
    .select({ row: t, k: keyText })
    .from(t)
    .where(
      and(
        visible(ctx, scope, t.ownerId),
        input.owner === "any" ? undefined : visible(ctx, input.owner === "me" ? "own" : "team", t.ownerId),
        input.ids && inArray(t.id, input.ids),
        input.archived ? isNotNull(t.archivedAt) : isNull(t.archivedAt),
        input.created === "any" ? undefined : gte(t.createdAt, CREATED_SINCE[input.created]),
        ...extra,
        after
          ? sql`(${key}, ${t.id}) ${sql.raw(input.dir === "asc" ? ">" : "<")} (${byName ? sql`${after[0]}` : sql`${after[0]}::timestamptz`}, ${after[1]}::uuid)`
          : undefined,
      ),
    )
    .orderBy(order(key), order(t.id))
    .limit(input.limit + 1);
  const updateScope = can(ctx.grants, `directory.${kind}.update`);
  const mayChange = (ownerId: string) =>
    !!updateScope && (updateScope === "all" || ownerId === ctx.userId || (updateScope === "team" && ctx.teamUserIds.includes(ownerId)));
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return {
    items: page.map((r) => ({
      ...(r.row as T["$inferSelect"]),
      /** May update this row's fields: active, and the update scope covers its owner. Owner change and archive check their own permissions. */
      canChange: !r.row.archivedAt && mayChange(r.row.ownerId),
    })),
    nextCursor: rows.length > input.limit && last ? encodeListCursor(input.sort, input.dir, last.k, last.row.id) : null,
  };
}

/** Name of a company the caller may read (RLS + company read scope), else null. */
async function readableCompany(tx: AppTx, ctx: RequestContext, companyId: string): Promise<{ name: string } | null> {
  const scope = can(ctx.grants, "directory.company.read");
  if (!scope) return null;
  const [c] = await tx
    .select({ name: companies.name })
    .from(companies)
    .where(and(eq(companies.id, companyId), visible(ctx, scope, companies.ownerId)));
  return c ?? null;
}

/**
 * Other modules link records only to companies/people the caller can read: else ValidationError on `<kind>Id` ("unknown <kind>").
 * A record that was merged into another one counts as unknown. The composite FK is the cross-tenant backstop.
 */
export async function assertReadable(tx: AppTx, ctx: RequestContext, kind: "company" | "person", id: string): Promise<void> {
  const linkable = await lockLinkable(tx, kind, [id]);
  const names = kind === "company" ? await readableCompanyNames(tx, ctx, [id]) : await readablePersonNames(tx, ctx, [id]);
  if (!linkable.has(id) || !names.has(id)) throw invalid(`${kind}Id`, `unknown ${kind}`);
}

/** A person may only link to a company the caller can read; the composite FK (0013) is the cross-tenant backstop. */
async function assertLinkableCompany(tx: AppTx, ctx: RequestContext, companyId: string | null | undefined): Promise<void> {
  if (companyId) await assertReadable(tx, ctx, "company", companyId);
}

/** The `cf` filters of a list query as conditions; definitions are read (RLS-scoped) only when there are any. */
const customFilters = async (tx: AppTx, objectType: FieldObjectType, column: AnyPgColumn, cf: string[] | undefined): Promise<SQL[]> =>
  cf?.length ? customFieldConditions(column, await loadFieldDefinitions(tx, objectType), cf) : [];

type Effects = { emit: (type: string, payload: unknown) => void; audit: (e: AuditEntry) => void };
/** Bulk actions are partial-success. `skipped` never says why, so ids the caller cannot see are not revealed. */
export type BulkResult = { changed: string[]; skipped: number };

/** archive / restore / set owner / scoped load, single and bulk: identical for companies and people. */
function lifecycle<T extends typeof companies | typeof people>(
  table: T,
  kind: "company" | "person",
  ev: { updated: string; archived: string; restored: string },
) {
  type Row = T["$inferSelect"];
  const idKey = kind === "company" ? "companyId" : "personId";
  const perm = (a: string) => `directory.${kind}.${a}`;
  /** lock: every write locks the row, so a read-merge-write (customFields) cannot lose a concurrent one. NO KEY: foreign key checks do not wait. */
  const load = async (tx: AppTx, ctx: RequestContext, scope: Scope, id: string, lock = false): Promise<Row> => {
    const q = tx.select().from(table as typeof companies).where(and(eq(table.id, id), visible(ctx, scope, table.ownerId)));
    const [row] = lock ? await q.for("no key update") : await q;
    if (!row) throw new NotFoundError(kind); // out of scope looks the same as missing: no existence leak
    return row as Row;
  };
  /** Rows among ids the scope may touch, locked; id order keeps lock order stable between concurrent batches. */
  const lockVisible = async (tx: AppTx, ctx: RequestContext, scope: Scope, ids: string[]): Promise<Row[]> =>
    (await tx
      .select()
      .from(table as typeof companies)
      .where(and(inArray(table.id, ids), visible(ctx, scope, table.ownerId)))
      .orderBy(table.id)
      .for("update")) as Row[];
  const write = async (tx: AppTx, id: string, set: Record<string, unknown>): Promise<Row> => {
    const [row] = await tx
      .update(table as typeof companies)
      .set({ ...set, updatedAt: new Date() })
      .where(eq(table.id, id))
      .returning();
    return row as Row;
  };

  const applyArchive = async (tx: AppTx, ctx: RequestContext, fx: Effects, before: Row, archive: boolean): Promise<Row> => {
    const after = await write(tx, before.id, { archivedAt: archive ? new Date() : null });
    fx.audit({ action: `${kind}.${archive ? "archived" : "restored"}`, entityType: kind, entityId: before.id, before, after });
    fx.emit(archive ? ev.archived : ev.restored, { tenantId: ctx.tenantId, [idKey]: before.id });
    return after;
  };
  const setArchived = (archive: boolean) =>
    defineMutation({
      name: `directory.${archive ? "archive" : "restore"}.${kind}`,
      permission: perm("archive"),
      input: idInput,
      run: async ({ tx, ctx, input, scope, ...fx }) => {
        const before = await load(tx, ctx, scope, input.id, true);
        if (archive === !!before.archivedAt) throw new ConflictError(archive ? "archived" : "not_archived");
        if (!archive && (await mergedAmong(tx, [before.id])).size) throw new ConflictError("merged"); // only undoing the merge brings it back
        return applyArchive(tx, ctx, fx, before, archive);
      },
    });
  const bulkSetArchived = (archive: boolean) =>
    defineMutation({
      name: `directory.bulk${archive ? "Archive" : "Restore"}.${kind}`,
      permission: perm("archive"),
      input: bulkIdsInput,
      run: async ({ tx, ctx, input, scope, ...fx }): Promise<BulkResult> => {
        const ids = [...new Set(input.ids)];
        const changed: string[] = [];
        const found = await lockVisible(tx, ctx, scope, ids);
        const merged = archive ? new Set<string>() : await mergedAmong(tx, found.map((r) => r.id));
        for (const before of found) {
          if (archive === !!before.archivedAt || merged.has(before.id)) continue; // already in the target state, or merged away
          await applyArchive(tx, ctx, fx, before, archive);
          changed.push(before.id);
        }
        return { changed, skipped: ids.length - changed.length };
      },
    });

  /** Why this update scope may not hand records to ownerId, or null when it may. */
  const ownerRuleViolation = (ctx: RequestContext, scope: Scope, ownerId: string): string | null =>
    scope === "own"
      ? `${perm("update")} with scope team or all (change owner)`
      : scope === "team" && ![ctx.userId, ...ctx.teamUserIds].includes(ownerId)
        ? `${perm("update")} with scope all (owner outside your teams)`
        : null;
  const assertActiveMember = async (tx: AppTx, ownerId: string) => {
    const [m] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, ownerId), eq(memberships.status, "active")))
      .for("share"); // waits for a concurrent removeMember of this user (it locks the membership for update)
    if (!m) throw invalid("ownerId", "not an active member of this organization");
  };
  const applyOwner = async (tx: AppTx, ctx: RequestContext, fx: Effects, before: Row, ownerId: string): Promise<Row> => {
    const after = await write(tx, before.id, { ownerId });
    fx.audit({ action: `${kind}.owner_changed`, entityType: kind, entityId: before.id, before, after });
    fx.emit(ev.updated, { tenantId: ctx.tenantId, [idKey]: before.id, changed: ["ownerId"] });
    return after;
  };
  const setOwner = defineMutation({
    name: `directory.setOwner.${kind}`,
    permission: perm("update"),
    input: setOwnerInput,
    run: async ({ tx, ctx, input, scope, ...fx }) => {
      const violation = ownerRuleViolation(ctx, scope, input.ownerId);
      if (violation) throw new ForbiddenError(violation);
      await assertActiveMember(tx, input.ownerId); // before the row lock: removeMember locks memberships first
      const before = await load(tx, ctx, scope, input.id, true);
      if (before.archivedAt) throw new ConflictError("archived");
      if (before.ownerId === input.ownerId) return before;
      return applyOwner(tx, ctx, fx, before, input.ownerId);
    },
  });
  const bulkSetOwner = defineMutation({
    name: `directory.bulkSetOwner.${kind}`,
    permission: perm("update"),
    input: bulkSetOwnerInput,
    run: async ({ tx, ctx, input, scope, ...fx }): Promise<BulkResult> => {
      // Depends on caller and new owner only, never on the ids: throwing reveals nothing about the records.
      const violation = ownerRuleViolation(ctx, scope, input.ownerId);
      if (violation) throw new ForbiddenError(violation);
      const ids = [...new Set(input.ids)];
      await assertActiveMember(tx, input.ownerId);
      const changed: string[] = [];
      for (const before of await lockVisible(tx, ctx, scope, ids)) {
        if (before.archivedAt || before.ownerId === input.ownerId) continue;
        await applyOwner(tx, ctx, fx, before, input.ownerId);
        changed.push(before.id);
      }
      return { changed, skipped: ids.length - changed.length };
    },
  });
  return {
    load,
    write,
    archive: setArchived(true),
    restore: setArchived(false),
    setOwner,
    bulkArchive: bulkSetArchived(true),
    bulkRestore: bulkSetArchived(false),
    bulkSetOwner,
  };
}

const company = lifecycle(companies, "company", {
  updated: DIRECTORY_COMPANY_UPDATED,
  archived: DIRECTORY_COMPANY_ARCHIVED,
  restored: DIRECTORY_COMPANY_RESTORED,
});
const person = lifecycle(people, "person", {
  updated: DIRECTORY_PERSON_UPDATED,
  archived: DIRECTORY_PERSON_ARCHIVED,
  restored: DIRECTORY_PERSON_RESTORED,
});

// ---------- companies ----------

/** `indexed` is not an input: list pages, pickers and the export must never reach the search functions. */
const companyList = (indexed: boolean) => defineQuery({
  name: "directory.listCompanies",
  permission: "directory.company.read",
  input: listCompaniesInput,
  run: async ({ tx, ctx, input, scope }) => {
    const q = input.q ? likePattern(input.q) : undefined;
    return listPage(tx, ctx, scope, companies, "company", input, [
      q ? or(ilike(companies.name, q), ilike(companies.domain, q)) : undefined,
      indexed && q ? await searchIdsFilter(tx, "search_company_ids", companies.id, q, scopeOwnerIds(ctx, scope)) : undefined,
      input.industry ? eq(companies.industry, input.industry) : undefined,
      ...companyFieldConditions(input.f),
      ...(await customFilters(tx, "company", companies.customFields, input.cf)),
    ]);
  },
});

export const listCompanies = companyList(false);
/** Ctrl+K only: listCompanies, narrowed first by the trigram index. */
export const searchCompanies = companyList(true);

const industriesQuery = defineQuery({
  name: "directory.listIndustries",
  permission: "directory.company.read",
  input: z.object({}),
  run: async ({ tx, ctx, scope }) =>
    (
      await tx
        .selectDistinct({ v: companies.industry })
        .from(companies)
        .where(and(visible(ctx, scope, companies.ownerId), isNotNull(companies.industry)))
        .orderBy(companies.industry)
        .limit(200)
    ).map((r) => r.v as string),
});

/** Distinct industries of the companies the caller may read, sorted, at most 200 (the list's industry filter). */
export const listIndustries = (ctx: RequestContext): Promise<string[]> => industriesQuery(ctx, {});

export const getCompany = defineQuery({
  name: "directory.getCompany",
  permission: "directory.company.read",
  input: idInput,
  run: async ({ tx, ctx, input, scope }) => {
    const row = await company.load(tx, ctx, scope, input.id);
    // Active people the caller may read; null without directory.person.read.
    const personScope = can(ctx.grants, "directory.person.read");
    if (!personScope) return { ...row, peopleCount: null };
    const [c] = await tx
      .select({ n: count() })
      .from(people)
      .where(and(eq(people.companyId, input.id), isNull(people.archivedAt), visible(ctx, personScope, people.ownerId)));
    return { ...row, peopleCount: c?.n ?? 0 };
  },
});

export const createCompany = defineMutation({
  name: "directory.createCompany",
  permission: "directory.company.create",
  input: createCompanyInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const customFields = await resolveCustomFields(tx, "company", CUSTOM_FIELDS_MAX, input.customFields);
    const [row] = await tx
      .insert(companies)
      .values({ ...input, domain: input.domain ?? domainFromWebsite(input.website), customFields, tenantId: ctx.tenantId, ownerId: actor(ctx) })
      .returning();
    audit({ action: "company.created", entityType: "company", entityId: row!.id, after: row });
    emit(DIRECTORY_COMPANY_CREATED, { tenantId: ctx.tenantId, companyId: row!.id });
    return row!;
  },
});

export const updateCompany = defineMutation({
  name: "directory.updateCompany",
  permission: "directory.company.update",
  input: updateCompanyInput,
  run: async ({ tx, ctx, input, scope, emit, audit }) => {
    const { id, ...rest } = input;
    const before = await company.load(tx, ctx, scope, id, true);
    if (before.archivedAt) throw new ConflictError("archived");
    const patch = defined(rest);
    const changed = Object.keys(patch);
    if (!changed.length) return before;
    patch.customFields = await resolveCustomFields(tx, "company", CUSTOM_FIELDS_MAX, patch.customFields, before.customFields as Record<string, unknown>);
    const after = await company.write(tx, id, defined(patch));
    audit({ action: "company.updated", entityType: "company", entityId: id, before, after });
    emit(DIRECTORY_COMPANY_UPDATED, { tenantId: ctx.tenantId, companyId: id, changed });
    return after;
  },
});

export const archiveCompany = company.archive;
export const restoreCompany = company.restore;
/** Requires directory.company.update with scope all, or team when the new owner is the caller or a teammate. */
export const setCompanyOwner = company.setOwner;
/** Bulk (max 100 ids, one transaction): the single-record rules per row; rows that cannot change are counted in `skipped`. */
export const bulkArchiveCompanies = company.bulkArchive;
export const bulkRestoreCompanies = company.bulkRestore;
export const bulkSetCompanyOwner = company.bulkSetOwner;

// ---------- people ----------

const personList = (indexed: boolean) => defineQuery({
  name: "directory.listPeople",
  permission: "directory.person.read",
  input: listPeopleInput,
  run: async ({ tx, ctx, input, scope }) => {
    const q = input.q ? likePattern(input.q) : undefined;
    const page = await listPage(tx, ctx, scope, people, "person", input, [
      input.company ? eq(people.companyId, input.company) : undefined,
      ...personFieldConditions(ctx, input.f),
      ...(await customFilters(tx, "person", people.customFields, input.cf)),
      q ? or(ilike(sql`${people.firstName} || ' ' || coalesce(${people.lastName}, '')`, q), ilike(people.email, q)) : undefined,
      indexed && q ? await searchIdsFilter(tx, "search_people_ids", people.id, q, scopeOwnerIds(ctx, scope)) : undefined,
    ]);
    // One query for the page's companies, same rule as readableCompany (getPerson).
    const readable = await readableCompanies(tx, ctx, page.items.flatMap((p) => (p.companyId ? [p.companyId] : [])));
    return {
      ...page,
      items: page.items.map((p) => {
        const c = p.companyId ? readable.get(p.companyId) : undefined;
        /** `companyArchived` is false as well when the caller may not read the company. */
        return { ...p, companyName: c?.name ?? null, companyArchived: !!c?.archivedAt };
      }),
    };
  },
});

export const listPeople = personList(false);
/** Ctrl+K only, as searchCompanies. */
export const searchPeople = personList(true);

export const getPerson = defineQuery({
  name: "directory.getPerson",
  permission: "directory.person.read",
  input: idInput,
  run: async ({ tx, ctx, input, scope }) => {
    const row = await person.load(tx, ctx, scope, input.id);
    const c = row.companyId ? await readableCompany(tx, ctx, row.companyId) : null;
    return { ...row, companyName: c?.name ?? null };
  },
});

export const createPerson = defineMutation({
  name: "directory.createPerson",
  permission: "directory.person.create",
  input: createPersonInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    await assertLinkableCompany(tx, ctx, input.companyId);
    const customFields = await resolveCustomFields(tx, "person", CUSTOM_FIELDS_MAX, input.customFields);
    const [row] = await tx
      .insert(people)
      .values({ ...input, customFields, tenantId: ctx.tenantId, ownerId: actor(ctx) })
      .returning();
    audit({ action: "person.created", entityType: "person", entityId: row!.id, after: row });
    emit(DIRECTORY_PERSON_CREATED, { tenantId: ctx.tenantId, personId: row!.id });
    return row!;
  },
});

export const updatePerson = defineMutation({
  name: "directory.updatePerson",
  permission: "directory.person.update",
  input: updatePersonInput,
  run: async ({ tx, ctx, input, scope, emit, audit }) => {
    const { id, ...rest } = input;
    const before = await person.load(tx, ctx, scope, id, true);
    if (before.archivedAt) throw new ConflictError("archived");
    const patch = defined(rest);
    const changed = Object.keys(patch);
    if (!changed.length) return before;
    await assertLinkableCompany(tx, ctx, patch.companyId);
    patch.customFields = await resolveCustomFields(tx, "person", CUSTOM_FIELDS_MAX, patch.customFields, before.customFields as Record<string, unknown>);
    const after = await person.write(tx, id, defined(patch));
    audit({ action: "person.updated", entityType: "person", entityId: id, before, after });
    emit(DIRECTORY_PERSON_UPDATED, { tenantId: ctx.tenantId, personId: id, changed });
    return after;
  },
});

export const archivePerson = person.archive;
export const restorePerson = person.restore;
/** Requires directory.person.update with scope all, or team when the new owner is the caller or a teammate. */
export const setPersonOwner = person.setOwner;
export const bulkArchivePeople = person.bulkArchive;
export const bulkRestorePeople = person.bulkRestore;
export const bulkSetPersonOwner = person.bulkSetOwner;

// ---------- import / export ----------

/** In-file dedupe on a row key: keeps the first row per key; rows without a key are always kept. */
function dropInFileDuplicates<T extends { row: number }>(
  rows: T[],
  keyOf: (row: T) => string | null,
): { unique: T[]; duplicateRows: number[] } {
  const seen = new Set<string>();
  const unique: T[] = [];
  const duplicateRows: number[] = [];
  for (const row of rows) {
    const key = keyOf(row);
    if (key !== null && seen.has(key)) {
      duplicateRows.push(row.row);
      continue;
    }
    if (key !== null) seen.add(key);
    unique.push(row);
  }
  return { unique, duplicateRows };
}

/** A company name as the import compares it: runs of any white space as one space. Lower-casing is left to Postgres on both sides. */
const matchForm = (lowered: SQL | AnyPgColumn) => sql<string>`btrim(regexp_replace(${lowered}, '[\\s\\u00a0\\u2007\\u202f\\ufeff]+', ' ', 'g'))`;
const matchNameColumn = matchForm(companies.nameKey);

/** The comparison form of each sent name. JavaScript lower-cases some letters differently (dotted I, final sigma). */
async function matchNames(tx: AppTx, names: string[]): Promise<Map<string, string>> {
  if (!names.length) return new Map();
  const { rows } = await tx.execute<{ name: string; key: string }>(
    sql`select name, ${matchForm(sql`lower(name)`)} as key from unnest(${sql.param(names)}::text[]) as name`,
  );
  return new Map(rows.map((r) => [r.name, r.key]));
}

/**
 * The company each row links to, among the active companies the caller may read, else null.
 * A domain decides when the row has one (oldest company with it); otherwise the name, only when exactly one company has it.
 */
async function matchCompanies(tx: AppTx, ctx: RequestContext, rows: ImportPersonRow[]): Promise<(string | null)[]> {
  const scope = can(ctx.grants, "directory.company.read");
  const domains = [...new Set(rows.flatMap((r) => (r.companyDomain ? [r.companyDomain] : [])))];
  const keys = await matchNames(tx, [...new Set(rows.flatMap((r) => (!r.companyDomain && r.companyName ? [r.companyName] : [])))]);
  const names = [...keys.values()];
  const byDomain = new Map<string, string>();
  const byName = new Map<string, string | null>();
  if (scope && (domains.length || names.length)) {
    const found = await tx
      .select({ id: companies.id, domain: companies.domain, name: matchNameColumn })
      .from(companies)
      .where(
        and(
          or(inArray(companies.domain, domains), inArray(matchNameColumn, names)),
          isNull(companies.archivedAt),
          visible(ctx, scope, companies.ownerId),
        ),
      )
      .orderBy(asc(companies.createdAt), asc(companies.id));
    for (const c of found) {
      if (c.domain && !byDomain.has(c.domain)) byDomain.set(c.domain, c.id);
      byName.set(c.name, byName.has(c.name) ? null : c.id);
    }
  }
  return rows.map((r) => {
    if (r.companyDomain) return byDomain.get(r.companyDomain) ?? null;
    return r.companyName ? (byName.get(keys.get(r.companyName) ?? "") ?? null) : null;
  });
}

/** Domains among the rows that a company the caller may read already has: the import skips those rows. */
async function existingDomains(tx: AppTx, ctx: RequestContext, rows: ImportCompanyRow[]): Promise<Set<string>> {
  const keys = [...new Set(rows.flatMap((r) => (r.domain ? [r.domain] : [])))];
  const scope = can(ctx.grants, "directory.company.read");
  if (!scope || !keys.length) return new Set();
  const found = await tx
    .select({ domain: companies.domain })
    .from(companies)
    .where(and(inArray(companies.domain, keys), visible(ctx, scope, companies.ownerId)));
  return new Set(found.flatMap((r) => (r.domain ? [r.domain] : [])));
}

/** The same for people and their email. */
async function existingEmails(tx: AppTx, ctx: RequestContext, rows: ImportPersonRow[]): Promise<Set<string>> {
  const keys = [...new Set(rows.flatMap((r) => (r.email ? [r.email] : [])))];
  const scope = can(ctx.grants, "directory.person.read");
  if (!scope || !keys.length) return new Set();
  const found = await tx
    .select({ email: people.email })
    .from(people)
    .where(and(inArray(people.email, keys), visible(ctx, scope, people.ownerId)));
  return new Set(found.flatMap((r) => (r.email ? [r.email] : [])));
}

/**
 * For rows without a domain: the compared form of each name, and the rows whose name a company the caller may read
 * (archived too) already has.
 */
async function compareNames(tx: AppTx, ctx: RequestContext, rows: ImportCompanyRow[]): Promise<Pick<ImportChunkPreview, "nameExistsRows" | "nameKeys">> {
  const named = rows.filter((r) => !r.domain);
  const keys = await matchNames(tx, [...new Set(named.map((r) => r.name))]);
  const nameKeys = named.map((r) => ({ row: r.row, key: keys.get(r.name)! }));
  const scope = can(ctx.grants, "directory.company.read");
  if (!scope || !named.length) return { nameExistsRows: [], nameKeys };
  const found = await tx
    .select({ name: matchNameColumn })
    .from(companies)
    .where(and(inArray(matchNameColumn, [...keys.values()]), visible(ctx, scope, companies.ownerId)));
  const names = new Set(found.map((r) => r.name));
  return { nameExistsRows: nameKeys.filter((n) => names.has(n.key)).map((n) => n.row), nameKeys };
}

const previewCompanies = defineQuery({
  name: "directory.previewImportCompanies",
  permission: "directory.company.create",
  input: importCompaniesInput,
  run: async ({ tx, ctx, input }): Promise<ImportChunkPreview> => {
    await resolveCustomFields(tx, "company", CUSTOM_FIELDS_MAX, {});
    const existing = await existingDomains(tx, ctx, input.rows);
    return {
      existingRows: input.rows.filter((r) => r.domain && existing.has(r.domain)).map((r) => r.row),
      ...(await compareNames(tx, ctx, input.rows)),
      unlinkedRows: [],
    };
  },
});

const previewPeople = defineQuery({
  name: "directory.previewImportPeople",
  permission: "directory.person.create",
  input: importPeopleInput,
  run: async ({ tx, ctx, input }): Promise<ImportChunkPreview> => {
    await resolveCustomFields(tx, "person", CUSTOM_FIELDS_MAX, {});
    const existing = await existingEmails(tx, ctx, input.rows);
    const skipped = input.rows.filter((r) => r.email && existing.has(r.email));
    const candidates = input.rows.filter((r) => !skipped.includes(r));
    const companyIds = await matchCompanies(tx, ctx, candidates);
    return {
      existingRows: skipped.map((r) => r.row),
      nameExistsRows: [],
      nameKeys: [],
      unlinkedRows: candidates.filter((r, i) => (r.companyDomain || r.companyName) && !companyIds[i]).map((r) => r.row),
    };
  },
});

/** The check step of the import for one chunk: the same matching as the import itself, no writes. */
export const previewImport = (ctx: RequestContext, kind: "companies" | "people", rows: unknown): Promise<ImportChunkPreview> =>
  (kind === "companies" ? previewCompanies : previewPeople)(ctx, { rows });

const countExport = (permission: string) =>
  defineMutation({
    name: "directory.countExport",
    permission,
    input: z.strictObject({}),
    run: ({ tx, ctx }) => consumeUsage(tx, ctx, "directory.export", 1, IMPORT_LIMITS.exportsPerHour),
  });
const countCompanyExport = countExport("directory.company.read");
const countPersonExport = countExport("directory.person.read");

/** Call before an export reads anything, so that parallel and cancelled exports count. Throws over the limit. */
export const consumeExport = (ctx: RequestContext, kind: "companies" | "people"): Promise<void> =>
  (kind === "companies" ? countCompanyExport : countPersonExport)(ctx, {});

/**
 * Before any work: one running chunk per user, a mark for this part of the file, and its rows counted.
 * A chunk that fails later leaves neither mark nor count. False: this user saved the same chunk within the hour.
 */
async function countImport(tx: AppTx, ctx: RequestContext, kind: "company" | "person", rows: { row: number }[]): Promise<boolean> {
  await lockUsage(tx, ctx, "directory.import");
  const chunk = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  try {
    // A limit of one per hour is the mark. The refused use only raises its own counter, so it is safe to commit.
    await consumeUsage(tx, ctx, `directory.import:${kind}:${chunk}`, 1, 1);
  } catch (e) {
    if (e instanceof UsageLimitError) return false;
    throw e;
  }
  await consumeUsage(tx, ctx, "directory.import", rows.length, IMPORT_LIMITS.rowsPerHour);
  return true;
}

/** The answer for a chunk that was saved before: nothing is created, every row already exists. */
const alreadyImported = (rows: { row: number }[]): ImportChunkResult => ({
  created: 0,
  duplicateRows: rows.map((r) => r.row).sort((a, b) => a - b),
  unlinkedRows: [],
});

/** One chunk of companies: validation, required custom fields, scoped dedupe, one insert, one audit/event per row. */
export const importCompanies: (ctx: RequestContext, input: z.input<typeof importCompaniesInput>) => Promise<ImportChunkResult> =
  defineMutation({
    name: "directory.importCompanies",
    permission: "directory.company.create",
    input: importCompaniesInput,
    run: async ({ tx, ctx, input, auditMany, emit }): Promise<ImportChunkResult> => {
      if (!(await countImport(tx, ctx, "company", input.rows))) return alreadyImported(input.rows);
      const customFields = (await resolveCustomFields(tx, "company", CUSTOM_FIELDS_MAX, {})) ?? {};
      const { unique, duplicateRows } = dropInFileDuplicates(input.rows, (r) => r.domain ?? null);
      const existing = await existingDomains(tx, ctx, unique);
      const toCreate: ImportCompanyRow[] = [];
      for (const row of unique) {
        if (row.domain && existing.has(row.domain)) duplicateRows.push(row.row);
        else toCreate.push(row);
      }
      const ownerId = actor(ctx);
      let created = 0;
      if (toCreate.length) {
        const values = toCreate.map((r) => ({
          name: r.name,
          domain: r.domain,
          website: r.website,
          phone: r.phone,
          industry: r.industry,
          address: r.address,
          customFields,
          tenantId: ctx.tenantId,
          ownerId,
        }));
        const inserted = await tx.insert(companies).values(values).returning();
        created = inserted.length;
        auditMany(inserted.map((row) => ({ action: "company.created", entityType: "company", entityId: row.id, after: row })));
        for (const row of inserted) {
          emit(DIRECTORY_COMPANY_CREATED, { tenantId: ctx.tenantId, companyId: row.id });
        }
      }
      duplicateRows.sort((a, b) => a - b);
      return { created, duplicateRows, unlinkedRows: [] };
    },
  });

/** One chunk of people: validation, required custom fields, scoped dedupe, company links, one insert, one audit/event per row. */
export const importPeople: (ctx: RequestContext, input: z.input<typeof importPeopleInput>) => Promise<ImportChunkResult> =
  defineMutation({
    name: "directory.importPeople",
    permission: "directory.person.create",
    input: importPeopleInput,
    run: async ({ tx, ctx, input, auditMany, emit }): Promise<ImportChunkResult> => {
      if (!(await countImport(tx, ctx, "person", input.rows))) return alreadyImported(input.rows);
      const customFields = (await resolveCustomFields(tx, "person", CUSTOM_FIELDS_MAX, {})) ?? {};
      const { unique, duplicateRows } = dropInFileDuplicates(input.rows, (r) => r.email ?? null);
      const existing = await existingEmails(tx, ctx, unique);
      const candidates: ImportPersonRow[] = [];
      for (const row of unique) {
        if (row.email && existing.has(row.email)) duplicateRows.push(row.row);
        else candidates.push(row);
      }
      const matched = await matchCompanies(tx, ctx, candidates);
      const linkable = await lockLinkable(tx, "company", [...new Set(matched.flatMap((id) => id ?? []))]);
      const companyIds = matched.map((id) => (id && linkable.has(id) ? id : null)); // merged since the match: reported as unlinked
      const unlinkedRows: number[] = [];
      const ownerId = actor(ctx);
      const values = candidates.map((r, i) => {
        const companyId = companyIds[i] ?? null;
        if ((r.companyDomain || r.companyName) && !companyId) unlinkedRows.push(r.row);
        return {
          firstName: r.firstName,
          lastName: r.lastName,
          email: r.email,
          phone: r.phone,
          jobTitle: r.jobTitle,
          companyId,
          customFields,
          tenantId: ctx.tenantId,
          ownerId,
        };
      });
      let created = 0;
      if (values.length) {
        const inserted = await tx.insert(people).values(values).returning();
        created = inserted.length;
        auditMany(inserted.map((row) => ({ action: "person.created", entityType: "person", entityId: row.id, after: row })));
        for (const row of inserted) {
          emit(DIRECTORY_PERSON_CREATED, { tenantId: ctx.tenantId, personId: row.id });
        }
      }
      duplicateRows.sort((a, b) => a - b);
      unlinkedRows.sort((a, b) => a - b);
      return { created, duplicateRows, unlinkedRows };
    },
  });

const recordCompanyExportInput = z.object({
  count: z.number().int().min(0).max(IMPORT_LIMITS.maxExportRows),
  view: companyViewQuery,
});
const recordPersonExportInput = z.object({
  count: z.number().int().min(0).max(IMPORT_LIMITS.maxExportRows),
  view: personViewQuery,
});

export const recordCompanyExport: (ctx: RequestContext, input: { count: number; view: CompanyViewQuery }) => Promise<void> =
  defineMutation({
    name: "directory.recordCompanyExport",
    permission: "directory.company.read",
    input: recordCompanyExportInput,
    run: async ({ ctx, input, audit }) => {
      audit({
        action: "company.exported",
        entityType: "tenant",
        entityId: ctx.tenantId,
        after: { count: input.count, view: input.view },
      });
    },
  });

export const recordPersonExport: (ctx: RequestContext, input: { count: number; view: PersonViewQuery }) => Promise<void> =
  defineMutation({
    name: "directory.recordPersonExport",
    permission: "directory.person.read",
    input: recordPersonExportInput,
    run: async ({ ctx, input, audit }) => {
      audit({
        action: "person.exported",
        entityType: "tenant",
        entityId: ctx.tenantId,
        after: { count: input.count, view: input.view },
      });
    },
  });
