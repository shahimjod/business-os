import { outboxEvents } from "@orbit/db";
import type { AppTx } from "../tenancy/with-tenant";
import type { RequestContext } from "./context";
import { toJson } from "./audit";

export async function emitEvent(tx: AppTx, ctx: RequestContext, type: string, payload: unknown): Promise<void> {
  await tx.insert(outboxEvents).values({ tenantId: ctx.tenantId, type, payload: toJson(payload) ?? {} });
}
