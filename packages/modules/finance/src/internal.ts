import { financeSettings } from "@orbit/db";
import { actorFor, can, ConflictError, defineMutation, defineQuery, ForbiddenError, NotFoundError, ValidationError, type AppTx, type RequestContext } from "@orbit/core";
import type { ZodType } from "zod";

export const actor = actorFor("finance");
export const VIEW = "finance.books.view";
export const MANAGE = "finance.books.manage";

export type Books = typeof financeSettings.$inferSelect;

type Service<O> = (ctx: RequestContext, rawInput: unknown) => Promise<O>;

/** Finance records have no owner, so a grant with scope own or team is refused. Every service function goes through this. */
const allOnly =
  <O>(permission: string, fn: Service<O>): Service<O> =>
  async (ctx, rawInput) => {
    if (can(ctx.grants, permission) !== "all") throw new ForbiddenError(permission);
    return fn(ctx, rawInput);
  };
export const financeMutation = <I, O>(def: Parameters<typeof defineMutation<I, O>>[0]): Service<O> => allOnly(def.permission, defineMutation(def));
export const financeQuery = <I, O>(def: Parameters<typeof defineQuery<I, O>>[0]): Service<O> => allOnly(def.permission, defineQuery(def));

/** A conflict that belongs to certain fields of the input, so that a form can show it there. */
export class FieldConflict extends ConflictError {
  constructor(code: string, readonly fields: string[]) {
    super(code);
  }
}

/** Checks what another part of the module passes in, so that the database never has to refuse it. */
export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new ValidationError(r.error.issues);
  return r.data;
}

/** The tenant's books (RLS leaves one row). With a lock it waits for a running change and returns the changed row. */
export async function requireBooks(tx: AppTx, lock?: "share" | "update"): Promise<Books> {
  const query = tx.select().from(financeSettings);
  const [books] = await (lock ? query.for(lock) : query);
  if (!books) throw new NotFoundError("books");
  return books;
}

/** Runs a write and turns a violation of one of these unique constraints into its typed error. */
export async function mapUnique<T>(write: Promise<T>, errors: Record<string, () => Error>): Promise<T> {
  try {
    return await write;
  } catch (e) {
    const c = (e as { cause?: { code?: string; constraint?: string } }).cause;
    const known = c?.code === "23505" && c.constraint ? errors[c.constraint] : undefined;
    throw known ? known() : e;
  }
}
