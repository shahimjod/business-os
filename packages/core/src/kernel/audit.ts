import { auditLog } from "@orbit/db";
import type { AppTx } from "../tenancy/with-tenant";
import type { RequestContext } from "./context";

export type AuditEntry = { action: string; entityType: string; entityId: string; before?: unknown; after?: unknown };

/** JSON-safe copy for jsonb columns: bigint (money) becomes a decimal string. */
export const toJson = (v: unknown): unknown =>
  v === undefined ? null : JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

export async function writeAudit(tx: AppTx, ctx: RequestContext, e: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values({
    tenantId: ctx.tenantId,
    actorUserId: ctx.userId,
    via: ctx.via,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    before: e.before === undefined ? null : toJson(e.before),
    after: e.after === undefined ? null : toJson(e.after),
    ip: ctx.ip ?? null,
    userAgent: ctx.userAgent ?? null,
  });
}
