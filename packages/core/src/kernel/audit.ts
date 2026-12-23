import { auditLog } from "@orbit/db";
import type { AppTx } from "../tenancy/with-tenant";
import type { RequestContext } from "./context";

export type AuditEntry = { action: string; entityType: string; entityId: string; before?: unknown; after?: unknown };

/** JSON-safe copy for jsonb columns: bigint (money) becomes a decimal string. */
export const toJson = (v: unknown): unknown =>
  v === undefined ? null : JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

const auditRow = (ctx: RequestContext, e: AuditEntry) => ({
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

export async function writeAudit(tx: AppTx, ctx: RequestContext, e: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values(auditRow(ctx, e));
}

/** Same rows as one writeAudit per entry, in multi-row inserts of at most AUDIT_CHUNK (bulk changes, few round trips). */
export const AUDIT_CHUNK = 1000;
export async function writeAuditMany(tx: AppTx, ctx: RequestContext, entries: AuditEntry[]): Promise<void> {
  for (let i = 0; i < entries.length; i += AUDIT_CHUNK) {
    await tx.insert(auditLog).values(entries.slice(i, i + AUDIT_CHUNK).map((e) => auditRow(ctx, e)));
  }
}
