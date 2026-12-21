import { sql } from "drizzle-orm";
import { pipelines, pipelineStages } from "@orbit/db";
import { ForbiddenError, ValidationError, writeAudit, type AppTx, type RequestContext } from "@orbit/core";

export const DEFAULT_PIPELINE = {
  name: "Sales",
  stages: [
    { name: "Lead", probabilityBps: 1000, kind: "open" },
    { name: "Qualified", probabilityBps: 2500, kind: "open" },
    { name: "Proposal", probabilityBps: 5000, kind: "open" },
    { name: "Negotiation", probabilityBps: 7500, kind: "open" },
    { name: "Won", probabilityBps: 10000, kind: "won" },
    { name: "Lost", probabilityBps: 0, kind: "lost" },
  ],
} as const;

export const invalid = (path: string, message: string): ValidationError =>
  new ValidationError([{ code: "custom", path: [path], message, input: undefined }]);

export function actor(ctx: RequestContext): string {
  if (!ctx.userId) throw new ForbiddenError("crm: a signed-in user is required");
  return ctx.userId;
}

/**
 * Idempotent: inserts the default pipeline + stages once per tenant, ever. The partial unique index
 * pipelines_tenant_default_uq makes a concurrent seeder wait, then insert nothing; is_default stays set on archive.
 * If an active pipeline already uses the name "Sales" (and no default exists), nothing is seeded and callers see the tenant's pipelines.
 * Writes from inside read queries (listPipelines, getBoard): needs a read-write primary transaction, never a replica or read-only tx.
 */
export async function ensureDefaultPipeline(tx: AppTx, ctx: RequestContext): Promise<void> {
  const seeded = await tx.execute(sql`select 1 from ${pipelines} where ${pipelines.isDefault} limit 1`);
  if (seeded.rows.length) return;
  const [p] = await tx
    .insert(pipelines)
    .values({ tenantId: ctx.tenantId, name: DEFAULT_PIPELINE.name, isDefault: true })
    // Targetless: an active non-default "Sales" (pipelines_tenant_name_uq) also means "insert nothing", never a 23505.
    .onConflictDoNothing()
    .returning({ id: pipelines.id });
  if (!p) return; // another transaction seeded it first
  await tx.insert(pipelineStages).values(
    DEFAULT_PIPELINE.stages.map((s, position) => ({ tenantId: ctx.tenantId, pipelineId: p.id, position, ...s })),
  );
  await writeAudit(tx, ctx, { action: "pipeline.seeded", entityType: "pipeline", entityId: p.id, after: DEFAULT_PIPELINE });
}
