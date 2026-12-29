import { sql } from "drizzle-orm";
import { usageCounters } from "@orbit/db";
import type { AppTx } from "../tenancy/with-tenant";
import type { RequestContext } from "./context";
import { actorFor } from "./helpers";

// Limits are per user, so a caller without one is refused.
const user = actorFor("usage");

export class UsageLimitError extends Error {
  readonly code = "usage_limit";
  constructor(readonly retryAfterSeconds: number) {
    super(`Usage limit reached, retry in ${retryAfterSeconds} s`);
  }
}

export class UsageBusyError extends Error {
  readonly code = "usage_busy";
}

/**
 * Allows one running `action` per user: refused at once rather than waiting, so blocked calls hold no database
 * connection. Released when the transaction ends.
 */
export async function lockUsage(tx: AppTx, ctx: RequestContext, action: string): Promise<void> {
  const { rows } = await tx.execute(
    sql`select pg_try_advisory_xact_lock(hashtext(${ctx.tenantId}::text || ':' || ${user(ctx)}::text || ':' || ${action}::text)) as locked`,
  );
  if (!(rows[0] as { locked: boolean }).locked) throw new UsageBusyError(`${action} is already running`);
}

/**
 * Counts `amount` against the user's limit for the hour that began with the first use. One statement, so parallel
 * calls cannot pass the limit together. Over the limit it throws, with the refused amount already added: roll back to
 * give it back. Committing never allows more, it only leaves the counter higher.
 */
export async function consumeUsage(tx: AppTx, ctx: RequestContext, action: string, amount: number, limit: number): Promise<void> {
  // A zero or negative amount would lower the counter.
  if (!Number.isSafeInteger(amount) || amount < 1) throw new RangeError(`amount must be a positive integer, got ${amount}`);
  const open = sql`${usageCounters.windowStart} > now() - interval '1 hour'`;
  const [row] = await tx
    .insert(usageCounters)
    .values({ tenantId: ctx.tenantId, userId: user(ctx), action, windowStart: sql`now()`, used: amount })
    .onConflictDoUpdate({
      target: [usageCounters.tenantId, usageCounters.userId, usageCounters.action],
      set: {
        windowStart: sql`case when ${open} then ${usageCounters.windowStart} else excluded.window_start end`,
        used: sql`case when ${open} then ${usageCounters.used} + excluded.used else excluded.used end`,
      },
    })
    .returning({
      used: usageCounters.used,
      retryAfter: sql<number>`greatest(1, ceil(extract(epoch from ${usageCounters.windowStart} + interval '1 hour' - now())))::int`,
    });
  if (row!.used > limit) throw new UsageLimitError(row!.retryAfter);
}
