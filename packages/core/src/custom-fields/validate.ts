import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { noNul } from "../contact/input";
import type { FieldDefinitionLike } from "./types";

/** Blank strings and empty arrays mean "no value". */
const blankToNull = (s: z.ZodType) =>
  z.preprocess((v) => ((typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0) ? null : v), s.nullable());

const text = (max: number) => z.string().trim().max(max).refine(noNul);

// TODO(#25): use the @orbit/core contact helpers for email/url/phone once they land.
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const url = z.string().trim().pipe(z.url({ protocol: /^https?$/ }).max(2048).refine(noNul));
const phone = z.string().trim().max(50).regex(/^\+?[0-9][0-9 ().-]*$/, "invalid phone");

/** `stored` is the record's value before this write. */
function valueSchema(def: FieldDefinitionLike, currencies: readonly string[], stored: unknown): z.ZodType {
  const active = new Set((def.options?.options ?? []).filter((o) => !o.archived).map((o) => o.value));
  const option = z.string().refine((v) => active.has(v), "unknown or archived option");
  switch (def.type) {
    case "text":
      return text(1_000);
    case "long_text":
      return text(10_000);
    case "number": {
      let n = z.number();
      if (def.options?.min !== undefined) n = n.min(def.options.min);
      if (def.options?.max !== undefined) n = n.max(def.options.max);
      return n;
    }
    case "money":
      return z.strictObject({
        // Integer minor units as a string (bigint-safe); 18 digits fits a signed 64-bit integer.
        amount: z.string().regex(/^-?\d{1,18}$/, "integer minor units").transform((a) => BigInt(a).toString()),
        currency: z.string().refine((c) => currencies.includes(c), "currency not enabled"),
      });
    case "date":
      return z.iso.date();
    case "datetime":
      return z.iso.datetime({ offset: true });
    case "boolean":
      return z.boolean();
    case "select":
      return option;
    case "multi_select": {
      // An archived option already on the record may stay while the others change.
      const held = new Set<unknown>(Array.isArray(stored) ? stored : []);
      return z
        .array(z.string().refine((v) => active.has(v) || held.has(v), "unknown or archived option"))
        .max(50)
        .refine((a) => new Set(a).size === a.length, "duplicate values");
    }
    case "email":
      return email;
    case "url":
      return url;
    case "phone":
      return phone;
  }
}

/**
 * Validates a `customFields` payload against the tenant's definitions (archived ones included).
 * Output holds only the sent keys; null means "clear". On update the caller merges it into the stored object;
 * pass the stored object as `current` so resending an archived field's unchanged value is accepted (and kept).
 */
export function buildCustomFieldsSchema(
  defs: readonly FieldDefinitionLike[],
  opts: { mode: "create" | "update"; currencies: readonly string[]; current?: Record<string, unknown> },
) {
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const schemas = new Map(defs.filter((d) => !d.archivedAt).map((d) => [d.key, blankToNull(valueSchema(d, opts.currencies, opts.current && Object.hasOwn(opts.current, d.key) ? opts.current[d.key] : undefined))]));
  return z.record(z.string(), z.unknown()).transform((input, ctx) => {
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(input)) {
      const def = byKey.get(key);
      if (!def) {
        ctx.addIssue({ code: "custom", path: [key], message: "unknown field" });
        continue;
      }
      if (def.archivedAt) {
        if (!isDeepStrictEqual(raw, opts.current && Object.hasOwn(opts.current, key) ? opts.current[key] : undefined)) ctx.addIssue({ code: "custom", path: [key], message: "field is archived" });
        continue;
      }
      const r = schemas.get(key)!.safeParse(raw);
      if (r.success) out[key] = r.data;
      else for (const i of r.error.issues) ctx.addIssue({ ...i, path: [key, ...i.path] } as Parameters<typeof ctx.addIssue>[0]);
    }
    for (const d of defs) {
      if (!d.required || d.archivedAt) continue;
      // Own properties only: a key like "constructor" must not resolve through Object.prototype.
      const has = Object.hasOwn(out, d.key);
      const missing = opts.mode === "create" ? !has || out[d.key] === null : has && out[d.key] === null;
      if (missing && !ctx.issues.some((i) => i.path?.[0] === d.key)) ctx.addIssue({ code: "custom", path: [d.key], message: "required" });
    }
    return out;
  });
}
