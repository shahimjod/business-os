import { outboxEvents } from "@orbit/db";
import type { AppTx } from "../tenancy/with-tenant";
import type { RequestContext } from "./context";
import { toJson } from "./audit";

export type OutboxEvent = { type: string; payload: unknown };

/** Multi-row inserts of at most EVENT_CHUNK, rows in the order given. */
export const EVENT_CHUNK = 1000;
export async function emitEventMany(tx: AppTx, ctx: RequestContext, events: OutboxEvent[]): Promise<void> {
  for (let i = 0; i < events.length; i += EVENT_CHUNK) {
    await tx
      .insert(outboxEvents)
      .values(events.slice(i, i + EVENT_CHUNK).map((e) => ({ tenantId: ctx.tenantId, type: e.type, payload: toJson(e.payload) ?? {} })));
  }
}

export async function emitEvent(tx: AppTx, ctx: RequestContext, type: string, payload: unknown): Promise<void> {
  await emitEventMany(tx, ctx, [{ type, payload }]);
}
