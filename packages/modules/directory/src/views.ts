import { and, asc, count, eq, or, sql, type SQL } from "drizzle-orm";
import { savedViews } from "@orbit/db";
import { can, ConflictError, defineMutation, defineQuery, ForbiddenError, NotFoundError, type RequestContext } from "@orbit/core";
import { idInput, noNul } from "@orbit/core/contact";
import { z } from "zod";
import { companyViewQuery, personViewQuery, type CompanyViewQuery, type PersonViewQuery } from "./view-schema";

export type ViewModule = "directory.company" | "directory.person";
export type SavedView = { id: string; name: string; shared: boolean; mine: boolean; query: CompanyViewQuery | PersonViewQuery };

const MAX_VIEWS_PER_MODULE = 50;
const SHARE = "views.view.share";
const READ: Record<ViewModule, string> = { "directory.company": "directory.company.read", "directory.person": "directory.person.read" };
const SCHEMA = { "directory.company": companyViewQuery.omit({ ids: true }), "directory.person": personViewQuery.omit({ ids: true }) } as const;

const name = z.string().trim().min(1).max(80).refine(noNul);
const moduleInput = z.object({ module: z.enum(["directory.company", "directory.person"]) });

const me = (ctx: RequestContext): string => {
  if (!ctx.userId) throw new ForbiddenError("saved views: a signed-in user is required");
  return ctx.userId;
};

/** Postgres error code, looking through the driver wrapper. Constraint names are never surfaced. */
const pgCode = (e: unknown): string | undefined => {
  for (let x: unknown = e; x && typeof x === "object"; x = (x as { cause?: unknown }).cause) {
    const c = (x as { code?: unknown }).code;
    if (typeof c === "string" && /^\d{5}$/.test(c)) return c;
  }
  return undefined;
};
/** @internal test seam: exported only so the 23514 mapping can be unit-tested; not part of the service API. */
export async function guarded<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const code = pgCode(e);
    if (code === "23505") throw new ConflictError("view_name_taken");
    if (code === "23503" || code === "23514") throw new ConflictError("view_invalid");
    throw e;
  }
}

type Row = typeof savedViews.$inferSelect;
/** Stored queries are re-parsed on read: stale keys are dropped, an unusable query falls back to defaults. */
const toView = (r: Row, userId: string): SavedView => {
  const schema = SCHEMA[r.module as ViewModule];
  const parsed = schema.safeParse(r.query);
  return { id: r.id, name: r.name, shared: r.shared, mine: r.ownerId === userId, query: parsed.success ? parsed.data : schema.parse({}) };
};

const createFor = <M extends ViewModule>(module: M) =>
  defineMutation({
    name: `directory.createView.${module}`,
    permission: READ[module],
    input: z.object({ module: z.literal(module), name, query: SCHEMA[module].strict(), shared: z.boolean().default(false) }),
    run: async ({ tx, ctx, input, ...fx }) => {
      const owner = me(ctx);
      if (input.shared && !can(ctx.grants, SHARE)) throw new ForbiddenError(SHARE);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.tenantId}::text || ':' || ${owner}::text || ':' || ${module}::text))`);
      const [cnt] = await tx.select({ n: count() }).from(savedViews).where(and(eq(savedViews.ownerId, owner), eq(savedViews.module, module)));
      if ((cnt?.n ?? 0) >= MAX_VIEWS_PER_MODULE) throw new ConflictError("view_limit");
      const [row] = await guarded(
        tx.insert(savedViews).values({ tenantId: ctx.tenantId, ownerId: owner, module, name: input.name, query: input.query, shared: input.shared }).returning(),
      );
      fx.audit({ action: "view.created", entityType: "saved_view", entityId: row!.id, after: row });
      return toView(row!, owner);
    },
  });
const createCompanyView = createFor("directory.company");
const createPersonView = createFor("directory.person");

export const createView = (ctx: RequestContext, raw: unknown): Promise<SavedView> =>
  (moduleInput.safeParse(raw).data?.module === "directory.person" ? createPersonView : createCompanyView)(ctx, raw);

const listFor = (module: ViewModule) =>
  defineQuery({
    name: `directory.listViews.${module}`,
    permission: READ[module],
    input: z.object({ module: z.literal(module) }),
    run: async ({ tx, ctx }) => {
      const owner = me(ctx);
      const where: SQL | undefined = and(eq(savedViews.module, module), or(eq(savedViews.ownerId, owner), eq(savedViews.shared, true)));
      const rows = await tx.select().from(savedViews).where(where).orderBy(asc(savedViews.name), asc(savedViews.id));
      return rows.map((r) => toView(r, owner));
    },
  });
const listCompanyViews = listFor("directory.company");
const listPersonViews = listFor("directory.person");

export const listViews = (ctx: RequestContext, raw: unknown): Promise<SavedView[]> =>
  (moduleInput.safeParse(raw).data?.module === "directory.person" ? listPersonViews : listCompanyViews)(ctx, raw);

/** Update/delete of one view. Ownership is part of the SQL filter, so a hidden or foreign view is simply not found. */
const ownedFor = <I extends { id: string }>(
  perm: string,
  kind: string,
  input: z.ZodType<I>,
  change: (input: I, ctx: RequestContext) => { name?: string; shared?: boolean } | null,
) =>
  defineMutation({
    name: `directory.${kind}View`,
    permission: perm,
    input,
    run: async ({ tx, ctx, input: i, ...fx }) => {
      const owner = me(ctx);
      const [before] = await tx.select().from(savedViews).where(and(eq(savedViews.id, i.id), eq(savedViews.ownerId, owner)));
      if (!before || !can(ctx.grants, READ[before.module as ViewModule])) throw new NotFoundError("view");
      const patch = change(i, ctx);
      if (!patch) {
        await tx.delete(savedViews).where(and(eq(savedViews.id, i.id), eq(savedViews.ownerId, owner)));
        fx.audit({ action: "view.deleted", entityType: "saved_view", entityId: i.id, before });
        return { id: i.id };
      }
      const [after] = await guarded(
        tx.update(savedViews).set({ ...patch, updatedAt: new Date() }).where(and(eq(savedViews.id, i.id), eq(savedViews.ownerId, owner))).returning(),
      );
      fx.audit({ action: kind === "share" ? "view.shared" : "view.renamed", entityType: "saved_view", entityId: i.id, before, after });
      return toView(after!, owner);
    },
  });

const renameInput = z.object({ id: z.uuid(), name });
const shareInput = z.object({ id: z.uuid(), shared: z.boolean() });
const shareChange = (i: { shared: boolean }, ctx: RequestContext) => {
  if (i.shared && !can(ctx.grants, SHARE)) throw new ForbiddenError(SHARE); // checked on every update
  return { shared: i.shared };
};

// The module is only known after loading the row, so pick the read permission the caller holds; the row's own module is re-checked in run.
const byGrant = <A, B>(ctx: RequestContext, a: (ctx: RequestContext, raw: unknown) => A, b: (ctx: RequestContext, raw: unknown) => B) =>
  can(ctx.grants, READ["directory.company"]) ? a : b;
const dispatch = (kind: "rename" | "delete" | "share") => {
  const make = (perm: string) =>
    kind === "rename"
      ? ownedFor(perm, kind, renameInput, (i) => ({ name: i.name }))
      : kind === "share"
        ? ownedFor(perm, kind, shareInput, shareChange)
        : ownedFor(perm, kind, idInput, () => null);
  const co = make(READ["directory.company"]);
  const pe = make(READ["directory.person"]);
  return (ctx: RequestContext, raw: unknown) => byGrant(ctx, co, pe)(ctx, raw);
};

export const renameView = dispatch("rename") as (ctx: RequestContext, raw: unknown) => Promise<SavedView>;
export const setViewShared = dispatch("share") as (ctx: RequestContext, raw: unknown) => Promise<SavedView>;
export const deleteView = dispatch("delete") as (ctx: RequestContext, raw: unknown) => Promise<{ id: string }>;
