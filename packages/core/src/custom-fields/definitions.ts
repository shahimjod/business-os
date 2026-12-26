import { asc, count, eq, sql } from "drizzle-orm";
import { fieldDefinitions } from "@orbit/db";
import { z } from "zod";
import { idInput, noNul } from "../contact/input";
import type { RequestContext } from "../kernel/context";
import { ConflictError, NotFoundError, ValidationError } from "../kernel/errors";
import { defineMutation, defineQuery } from "../kernel/mutation";
import type { AppTx } from "../tenancy/with-tenant";
import { toFieldKey } from "./keys";
import { FIELD_OBJECT_TYPES, FIELD_TYPES, type FieldDefinition, type FieldObjectType, type FieldOptions, type FieldType, type SelectOption } from "./types";

export const CUSTOM_FIELD_CHANGED = "org.field.changed";
export type CustomFieldChangedEvent = {
  tenantId: string;
  fieldId?: string; // absent on "reordered"
  objectType: FieldObjectType;
  action: "created" | "updated" | "archived" | "restored" | "reordered";
};

const MANAGE = "org.field.manage";
const MAX_ACTIVE = 100;
const MAX_TOTAL = 500; // active + archived: every record write loads them all
const MAX_OPTIONS = 100;

const invalid = (path: (string | number)[], message: string) => new ValidationError([{ code: "custom", path, message, input: undefined }]);

const objectType = z.enum(FIELD_OBJECT_TYPES);
const label = z.string().trim().min(1).max(100).refine(noNul);
const helpText = z.string().trim().max(500).refine(noNul).nullable().optional();
const optionsInput = z.strictObject({
  options: z
    .array(z.strictObject({ value: z.string().optional(), label, archived: z.boolean().optional() }))
    .min(1)
    .max(MAX_OPTIONS)
    .optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});
type OptionsInput = z.infer<typeof optionsInput>;

const listInput = z.object({ objectType, includeArchived: z.boolean().optional() });
const createInput = z.strictObject({
  objectType,
  label,
  type: z.enum(FIELD_TYPES),
  helpText,
  required: z.boolean().default(false),
  options: optionsInput.optional(),
});
// Strict: key, type and objectType are immutable, so sending them is an error rather than silently ignored.
const updateInput = z.strictObject({
  id: z.uuid(),
  /** updatedAt of the version the edit started from: a stale one is refused. */
  expectedUpdatedAt: z.iso.datetime().optional(),
  label: label.optional(),
  helpText,
  required: z.boolean().optional(),
  options: optionsInput.optional(),
  position: z.number().int().min(0).max(10_000).optional(),
});
const reorderInput = z.object({ objectType, ids: z.array(z.uuid()).max(MAX_ACTIVE) });

export type CreateFieldDefinitionInput = z.input<typeof createInput>;
export type UpdateFieldDefinitionInput = z.input<typeof updateInput>;

/** Case, Unicode form and extra spaces do not show on screen, so they do not tell two labels apart. */
const shownAs = (label: string) => label.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
export const sameLabel = (a: string, b: string) => shownAs(a) === shownAs(b);

/**
 * Stored options for a type. Select option values are generated from labels and immutable;
 * every previous option must still be present (archive it instead of removing it).
 */
function normalizeOptions(type: FieldType, input: OptionsInput | undefined, prev: SelectOption[]): FieldOptions {
  const isSelect = type === "select" || type === "multi_select";
  if (isSelect) {
    if (!input?.options || input.min !== undefined || input.max !== undefined) throw invalid(["options"], "select fields need options only");
    const known = new Set(prev.map((o) => o.value));
    const used = new Set<string>();
    const out = input.options.map((o, i): SelectOption => {
      if (o.value !== undefined && !known.has(o.value)) throw invalid(["options", "options", i, "value"], "unknown option");
      if (o.value !== undefined && used.has(o.value)) throw invalid(["options", "options", i, "value"], "duplicate option");
      const value = o.value ?? toFieldKey(o.label, [...known, ...used]);
      used.add(value);
      return o.archived ? { value, label: o.label, archived: true } : { value, label: o.label };
    });
    if (prev.some((o) => !used.has(o.value))) throw invalid(["options", "options"], "options cannot be removed; archive them");
    const active = out.filter((o) => !o.archived);
    for (const o of active) {
      const old = prev.find((p) => p.value === o.value);
      if (old && !old.archived && sameLabel(old.label, o.label)) continue; // existing duplicates stay editable
      if (active.some((other) => other !== o && sameLabel(other.label, o.label))) throw new ConflictError("option_label_taken");
    }
    return { options: out };
  }
  if (type === "number") {
    if (input?.options) throw invalid(["options"], "number fields take only min and max");
    if (input?.min !== undefined && input.max !== undefined && input.min > input.max) throw invalid(["options"], "min must not exceed max");
    const o = { ...(input?.min !== undefined && { min: input.min }), ...(input?.max !== undefined && { max: input.max }) };
    return Object.keys(o).length ? o : null;
  }
  if (input) throw invalid(["options"], `${type} fields take no options`);
  return null;
}

/** All definitions of an object type (archived included), in display order. For modules validating customFields in their own transaction. */
export async function loadFieldDefinitions(tx: AppTx, type: FieldObjectType): Promise<FieldDefinition[]> {
  const rows = await tx
    .select()
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.objectType, type))
    .orderBy(asc(fieldDefinitions.position), asc(fieldDefinitions.createdAt), asc(fieldDefinitions.id));
  return rows as FieldDefinition[];
}

async function load(tx: AppTx, id: string, lock = false): Promise<FieldDefinition> {
  const q = tx.select().from(fieldDefinitions).where(eq(fieldDefinitions.id, id));
  const [row] = lock ? await q.for("update") : await q;
  if (!row) throw new NotFoundError("field");
  return row as FieldDefinition;
}

async function write(tx: AppTx, id: string, set: Partial<typeof fieldDefinitions.$inferInsert>): Promise<FieldDefinition> {
  const [row] = await tx
    .update(fieldDefinitions)
    .set({ ...set, updatedAt: new Date() })
    .where(eq(fieldDefinitions.id, id))
    .returning();
  return row as FieldDefinition;
}

/** Serializes create, restore and rename per tenant + object type until the transaction ends. */
async function lockType(tx: AppTx, ctx: RequestContext, type: FieldObjectType): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.tenantId}::text || ':' || ${type}))`);
}

/** Call with the type locked. */
function assertLabelFree(defs: readonly FieldDefinition[], label: string, id?: string): void {
  if (defs.some((d) => d.id !== id && !d.archivedAt && sameLabel(d.label, label))) throw new ConflictError("label_taken");
}

/**
 * Locks the object type, then checks the limits.
 * `creating` also checks the total cap (a restore does not change the total).
 */
async function lockAndCheckLimits(tx: AppTx, ctx: RequestContext, type: FieldObjectType, creating: boolean): Promise<void> {
  await lockType(tx, ctx, type);
  const [c] = await tx
    .select({ total: count(), active: count(sql`case when ${fieldDefinitions.archivedAt} is null then 1 end`) })
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.objectType, type));
  if ((c?.active ?? 0) >= MAX_ACTIVE) throw new ConflictError(`at most ${MAX_ACTIVE} active fields per object type`);
  if (creating && (c?.total ?? 0) >= MAX_TOTAL) throw new ConflictError(`at most ${MAX_TOTAL} fields (archived included) per object type`);
}

// Backstop: the lock above serializes key generation; the unique (tenant, object type, key) constraint rejects anything else.
const keyRace = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    const c = (e as { cause?: { code?: string; constraint?: string } }).cause;
    if (c?.code === "23505" && c.constraint === "field_definitions_tenant_id_object_type_key_unique") throw new ConflictError("field_key_taken");
    throw e;
  }
};

const changed = (ctx: RequestContext, def: FieldDefinition, action: CustomFieldChangedEvent["action"]): CustomFieldChangedEvent => ({
  tenantId: ctx.tenantId,
  fieldId: def.id,
  objectType: def.objectType,
  action,
});

// Reading definitions needs only the object's read permission, so the query is picked per object type.
const READ_PERMISSION = { company: "directory.company.read", person: "directory.person.read", deal: "crm.deal.read" } as const;
const listQueries = Object.fromEntries(
  FIELD_OBJECT_TYPES.map((t) => [
    t,
    defineQuery({
      name: `org.listFieldDefinitions.${t}`,
      permission: READ_PERMISSION[t],
      input: listInput,
      run: async ({ tx, input }) => {
        const defs = await loadFieldDefinitions(tx, input.objectType);
        return input.includeArchived ? defs : defs.filter((d) => !d.archivedAt);
      },
    }),
  ]),
) as Record<FieldObjectType, (ctx: RequestContext, raw: unknown) => Promise<FieldDefinition[]>>;

export function listFieldDefinitions(ctx: RequestContext, raw: unknown): Promise<FieldDefinition[]> {
  const parsed = listInput.safeParse(raw);
  if (!parsed.success) return Promise.reject(new ValidationError(parsed.error.issues));
  return listQueries[parsed.data.objectType](ctx, parsed.data);
}

export const createFieldDefinition = defineMutation({
  name: "org.createFieldDefinition",
  permission: MANAGE,
  input: createInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const options = normalizeOptions(input.type, input.options, []);
    await lockAndCheckLimits(tx, ctx, input.objectType, true);
    const existing = await loadFieldDefinitions(tx, input.objectType);
    assertLabelFree(existing, input.label);
    const [row] = await keyRace(
      tx
      .insert(fieldDefinitions)
      .values({
        tenantId: ctx.tenantId,
        objectType: input.objectType,
        key: toFieldKey(input.label, existing.map((d) => d.key)),
        label: input.label,
        type: input.type,
        helpText: input.helpText ?? null,
        required: input.required,
        options,
        position: existing.reduce((m, d) => Math.max(m, d.position + 1), 0),
      })
      .returning(),
    );
    const def = row as FieldDefinition;
    audit({ action: "field.created", entityType: "field_definition", entityId: def.id, after: def });
    emit(CUSTOM_FIELD_CHANGED, changed(ctx, def, "created"));
    return def;
  },
});

export const updateFieldDefinition = defineMutation({
  name: "org.updateFieldDefinition",
  permission: MANAGE,
  input: updateInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const { id, expectedUpdatedAt, options, ...rest } = input;
    const before = await load(tx, id, true);
    // Both sides are cut to milliseconds by the driver, so Postgres microseconds cannot cause a false mismatch.
    if (expectedUpdatedAt !== undefined && Date.parse(expectedUpdatedAt) !== before.updatedAt.getTime()) throw new ConflictError("field_changed");
    if (before.archivedAt) throw new ConflictError("archived");
    const patch: Partial<typeof fieldDefinitions.$inferInsert> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    if (options !== undefined) patch.options = normalizeOptions(before.type, options, before.options?.options ?? []);
    if (!Object.keys(patch).length) return before;
    if (rest.label !== undefined && !sameLabel(rest.label, before.label)) {
      await lockType(tx, ctx, before.objectType);
      assertLabelFree(await loadFieldDefinitions(tx, before.objectType), rest.label, id);
    }
    const after = await write(tx, id, patch);
    audit({ action: "field.updated", entityType: "field_definition", entityId: id, before, after });
    emit(CUSTOM_FIELD_CHANGED, changed(ctx, after, "updated"));
    return after;
  },
});

const setArchived = (archive: boolean) =>
  defineMutation({
    name: `org.${archive ? "archive" : "restore"}FieldDefinition`,
    permission: MANAGE,
    input: idInput,
    run: async ({ tx, ctx, input, emit, audit }) => {
      const before = await load(tx, input.id);
      if (archive === !!before.archivedAt) throw new ConflictError(archive ? "archived" : "not_archived");
      if (!archive) {
        await lockAndCheckLimits(tx, ctx, before.objectType, false);
        assertLabelFree(await loadFieldDefinitions(tx, before.objectType), before.label, before.id);
      }
      const after = await write(tx, input.id, { archivedAt: archive ? new Date() : null });
      const action = archive ? "archived" : "restored";
      audit({ action: `field.${action}`, entityType: "field_definition", entityId: input.id, before, after });
      emit(CUSTOM_FIELD_CHANGED, changed(ctx, after, action));
      return after;
    },
  });

/** Hides the field from forms and record pages; stored values stay and come back on restore. */
export const archiveFieldDefinition = setArchived(true);
export const restoreFieldDefinition = setArchived(false);

/** `ids` must list every active definition of the object type exactly once; positions become their index. */
export const reorderFieldDefinitions = defineMutation({
  name: "org.reorderFieldDefinitions",
  permission: MANAGE,
  input: reorderInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const active = (await loadFieldDefinitions(tx, input.objectType)).filter((d) => !d.archivedAt);
    const byId = new Map(active.map((d) => [d.id, d]));
    if (input.ids.length !== active.length || new Set(input.ids).size !== input.ids.length || !input.ids.every((id) => byId.has(id))) {
      throw invalid(["ids"], "must list every active field exactly once");
    }
    for (const [position, id] of input.ids.entries()) {
      const before = byId.get(id)!;
      if (before.position === position) continue;
      const after = await write(tx, id, { position });
      audit({ action: "field.reordered", entityType: "field_definition", entityId: id, before, after });
    }
    emit(CUSTOM_FIELD_CHANGED, { tenantId: ctx.tenantId, objectType: input.objectType, action: "reordered" } satisfies CustomFieldChangedEvent);
  },
});
