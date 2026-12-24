import type { ZodType } from "zod";
import { can } from "../rbac/can";
import type { Scope } from "../rbac/permissions";
import { withTenant, type AppTx } from "../tenancy/with-tenant";
import { writeAudit, writeAuditMany, type AuditEntry } from "./audit";
import type { RequestContext } from "./context";
import { ForbiddenError, ValidationError } from "./errors";
import { emitEventMany, type OutboxEvent } from "./outbox";

function prepare<I>(schema: ZodType<I>, permission: string, ctx: RequestContext, raw: unknown): { input: I; scope: Scope } {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.issues);
  const scope = can(ctx.grants, permission);
  if (!scope) throw new ForbiddenError(permission);
  return { input: parsed.data, scope };
}

export function defineMutation<I, O>(def: {
  name: string;
  permission: string;
  input: ZodType<I>;
  run: (args: {
    tx: AppTx;
    ctx: RequestContext;
    input: I;
    scope: Scope;
    emit: (type: string, payload: unknown) => void;
    audit: (e: AuditEntry) => void;
    /** Many entries in chunked multi-row inserts; same rows as calling audit() for each. */
    auditMany: (entries: AuditEntry[]) => void;
  }) => Promise<O>;
}): (ctx: RequestContext, rawInput: unknown) => Promise<O> {
  return async (ctx, rawInput) => {
    const { input, scope } = prepare(def.input, def.permission, ctx, rawInput);
    return withTenant(ctx.tenantId, async (tx) => {
      const queue: Array<() => Promise<void>> = [];
      const events: OutboxEvent[] = [];
      const out = await def.run({
        tx,
        ctx,
        input,
        scope,
        emit: (type, payload) => void events.push({ type, payload }),
        audit: (e) => void queue.push(() => writeAudit(tx, ctx, e)),
        auditMany: (es) => void queue.push(() => writeAuditMany(tx, ctx, es)),
      });
      for (const w of queue) await w();
      await emitEventMany(tx, ctx, events);
      return out;
    });
  };
}

export function defineQuery<I, O>(def: {
  name: string;
  permission: string;
  input: ZodType<I>;
  run: (args: { tx: AppTx; ctx: RequestContext; input: I; scope: Scope }) => Promise<O>;
}): (ctx: RequestContext, rawInput: unknown) => Promise<O> {
  return async (ctx, rawInput) => {
    const { input, scope } = prepare(def.input, def.permission, ctx, rawInput);
    return withTenant(ctx.tenantId, (tx) => def.run({ tx, ctx, input, scope }));
  };
}
