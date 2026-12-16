import { eq, notInArray, sql } from "drizzle-orm";
import { outboxEvents, workerDb, type Db } from "@orbit/db";
import { handlersFor } from "./handlers";

export { registerHandler } from "./handlers";

const MAX_ATTEMPTS = 10;
let defaultDb: Db | undefined;

/** One event per short transaction, claimed FOR UPDATE SKIP LOCKED so concurrent workers never double-run an event. */
export async function dispatchBatch(opts: { limit?: number; db?: Db } = {}): Promise<{ processed: number; failed: number }> {
  const db = opts.db ?? (defaultDb ??= workerDb());
  const limit = opts.limit ?? 50;
  let processed = 0;
  let failed = 0;
  const failedIds: string[] = []; // failed rows stay eligible; retry them next batch, not in this loop
  while (processed + failed < limit) {
    const claimed = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(outboxEvents)
        .where(
          sql`${outboxEvents.processedAt} is null and ${outboxEvents.attempts} < ${MAX_ATTEMPTS} and ${failedIds.length ? notInArray(outboxEvents.id, failedIds) : sql`true`}`,
        )
        .orderBy(outboxEvents.id)
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return null;
      try {
        const event = { id: row.id, tenantId: row.tenantId, type: row.type, payload: row.payload };
        for (const h of handlersFor(row.type)) await h(event);
        await tx.update(outboxEvents).set({ processedAt: sql`now()` }).where(eq(outboxEvents.id, row.id));
        return "ok" as const;
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 2000);
        await tx
          .update(outboxEvents)
          .set({ attempts: sql`${outboxEvents.attempts} + 1`, lastError: msg })
          .where(eq(outboxEvents.id, row.id));
        failedIds.push(row.id);
        return "failed" as const;
      }
    });
    if (!claimed) break;
    if (claimed === "ok") processed++;
    else failed++;
  }
  return { processed, failed };
}
