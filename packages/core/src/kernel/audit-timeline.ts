import { and, desc, eq, sql } from "drizzle-orm";
import { auditLog, user } from "@orbit/db";
import { z } from "zod";
import { can } from "../rbac/can";
import type { AppTx } from "../tenancy/with-tenant";
import type { RequestContext } from "./context";
import { ValidationError } from "./errors";

export type TimelineItem = {
  id: string;
  action: string;
  actorName: string | null;
  via: string;
  createdAt: Date;
  changedFields: string[];
  /** Present only with org.audit.values. */
  before?: unknown;
  after?: unknown;
};
export type Timeline = { items: TimelineItem[]; nextCursor: string | null };

const PAGE = 20;
const HIDDEN = new Set(["id", "tenantId", "updatedAt", "nameKey"]);

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
// Sorted keys: before/after may come from different writers, so nested key order must not count as a change.
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([k, x]) => [k, canonical(x)])) : v;
const differs = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) !== JSON.stringify(canonical(b));

/** Sorted top-level keys whose value differs; customFields is reported per key as customFields.<key>. */
export function changedFields(before: unknown, after: unknown): string[] {
  const b = obj(before);
  const a = obj(after);
  const out: string[] = [];
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (HIDDEN.has(k) || !differs(b[k], a[k])) continue;
    if (k !== "customFields") {
      out.push(k);
      continue;
    }
    const bc = obj(b[k]);
    const ac = obj(a[k]);
    for (const ck of new Set([...Object.keys(bc), ...Object.keys(ac)])) if (differs(bc[ck], ac[ck])) out.push(`customFields.${ck}`);
  }
  return out.sort();
}

// Full microsecond precision: a millisecond Date in the cursor would skip rows within the same millisecond.
const createdAtKey = sql<string>`to_char(${auditLog.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const encodeCursor = (createdAt: string, id: string) => Buffer.from(JSON.stringify([createdAt, id])).toString("base64url");
function decodeCursor(cursor: string): [string, string] {
  try {
    const r = z.tuple([z.iso.datetime(), z.uuid()]).safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    if (r.success) return r.data;
  } catch {
    // fall through
  }
  throw new ValidationError([{ code: "custom", path: ["cursor"], message: "invalid cursor", input: undefined }]);
}

/**
 * One keyset page (newest first) of an entity's audit rows. The caller must check record read access first:
 * this reads audit_log under RLS only. before/after are included only with org.audit.values.
 */
export async function readAuditTimeline(
  tx: AppTx,
  ctx: RequestContext,
  entity: { entityType: string; entityId: string; cursor?: string | undefined },
): Promise<Timeline> {
  const after = entity.cursor ? decodeCursor(entity.cursor) : undefined;
  const rows = await tx
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorName: user.name,
      via: auditLog.via,
      createdAt: auditLog.createdAt,
      key: createdAtKey,
      before: auditLog.before,
      after: auditLog.after,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorUserId))
    .where(
      and(
        eq(auditLog.entityType, entity.entityType),
        eq(auditLog.entityId, entity.entityId),
        after ? sql`(${auditLog.createdAt}, ${auditLog.id}) < (${after[0]}::timestamptz, ${after[1]}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(PAGE + 1);
  const values = !!can(ctx.grants, "org.audit.values");
  const page = rows.slice(0, PAGE);
  const last = page.at(-1);
  return {
    items: page.map(({ id, action, actorName, via, createdAt, before, after }) => ({
      id,
      action,
      actorName,
      via,
      createdAt,
      changedFields: changedFields(before, after),
      ...(values ? { before, after } : {}),
    })),
    nextCursor: rows.length > PAGE && last ? encodeCursor(last.key, last.id) : null,
  };
}
