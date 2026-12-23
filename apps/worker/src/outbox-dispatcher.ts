import { eq, sql } from "drizzle-orm";
import { outboxEvents, workerDb, type Db } from "@orbit/db";
import { handlersFor } from "./handlers";

export { registerHandler } from "./handlers";

const MAX_ATTEMPTS = 10;
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error("handler timeout")), ms)));
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

let defaultDb: Db | undefined;

/** One event per short transaction, claimed FOR UPDATE SKIP LOCKED so concurrent workers never double-run an event. */
export async function dispatchBatch(opts: { limit?: number; db?: Db; handlerTimeoutMs?: number } = {}): Promise<{ processed: number; failed: number; dropped: number }> {
  const db = opts.db ?? (defaultDb ??= workerDb());
  const limit = opts.limit ?? 50;
  let processed = 0;
  let failed = 0;
  let dropped = 0;
  const timeoutMs = opts.handlerTimeoutMs ?? 30_000;
  while (processed + failed < limit) {
    const claimed = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(outboxEvents)
        .where(
          sql`${outboxEvents.processedAt} is null and ${outboxEvents.attempts} < ${MAX_ATTEMPTS} and ${outboxEvents.availableAt} <= now()`,
        )
        .orderBy(outboxEvents.id)
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return null;
      try {
        const event = { id: row.id, tenantId: row.tenantId, type: row.type, payload: row.payload };
        for (const h of handlersFor(row.type)) await withTimeout(h(event), timeoutMs);
        await tx.update(outboxEvents).set({ processedAt: sql`now()` }).where(eq(outboxEvents.id, row.id));
        return "ok" as const;
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 2000);
        await tx
          .update(outboxEvents)
          .set({
            attempts: sql`${outboxEvents.attempts} + 1`,
            lastError: msg,
            availableAt: sql`now() + least(power(2, ${outboxEvents.attempts}), 3600) * interval '1 second'`,
          })
          .where(eq(outboxEvents.id, row.id));
        if (row.attempts + 1 >= MAX_ATTEMPTS) {
          // No payload: it may contain personal data.
          console.error("outbox event dropped after max attempts", { id: row.id, type: row.type, tenantId: row.tenantId, lastError: msg });
          return "dropped" as const;
        }
        return "failed" as const;
      }
    });
    if (!claimed) break;
    if (claimed === "ok") processed++;
    else {
      failed++;
      if (claimed === "dropped") dropped++;
    }
  }
  return { processed, failed, dropped };
}
