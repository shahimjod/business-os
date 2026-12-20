import { and, desc, eq, sql } from "drizzle-orm";
import { auditLog, companies, people, user } from "@orbit/db";
import { can, defineQuery, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { z } from "zod";
import { visible } from "./service";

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
const ENTITIES = { company: companies, person: people } as const;

const timelineInput = z.object({ entityType: z.enum(["company", "person"]), entityId: z.uuid(), cursor: z.string().max(256).optional() });

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
// Sorted keys: before/after may come from different writers, so nested key order must not count as a change.
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([k, x]) => [k, canonical(x)])) : v;
const differs = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) !== JSON.stringify(canonical(b));

/** Exported for tests. Sorted top-level keys whose value differs; customFields is reported per key as customFields.<key>. */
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

const timelineQuery = (kind: keyof typeof ENTITIES) =>
  defineQuery({
    name: `directory.timeline.${kind}`,
    permission: `directory.${kind}.read`,
    input: timelineInput,
    run: async ({ tx, ctx, input, scope }): Promise<Timeline> => {
      const table = ENTITIES[kind];
      const [record] = await tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.id, input.entityId), visible(ctx, scope, table.ownerId)));
      if (!record) throw new NotFoundError(kind); // out of scope looks the same as missing
      const after = input.cursor ? decodeCursor(input.cursor) : undefined;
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
            eq(auditLog.entityType, kind),
            eq(auditLog.entityId, input.entityId),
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
    },
  });

const queries = { company: timelineQuery("company"), person: timelineQuery("person") };

/** Audit history of one company or person. Callers who cannot read the record get NotFoundError, never Forbidden. */
export async function getRecordTimeline(ctx: RequestContext, rawInput: unknown): Promise<Timeline> {
  const parsed = timelineInput.safeParse(rawInput);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  const kind = parsed.data.entityType;
  if (!can(ctx.grants, `directory.${kind}.read`)) throw new NotFoundError(kind);
  return queries[kind](ctx, parsed.data);
}
