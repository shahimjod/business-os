import { noNul } from "@orbit/core/contact";
import { CUSTOM_FILTERS_MAX } from "@orbit/core/custom-fields/limits";
import { z } from "zod";

const CONDITIONS = ["contains", "not_contains", "is", "starts", "empty", "not_empty"] as const;
export type FieldCondition = (typeof CONDITIONS)[number];

const LIMITS = { max: 5, maxLength: 100 };
/** What the "Filter by fields" panel offers: the fields, the number of conditions and the length of a value. */
export const companyFieldFilters = { fields: ["name", "domain", "website", "phone", "city", "region", "country"], ...LIMITS } as const;
export const personFieldFilters = { fields: ["firstName", "lastName", "email", "phone", "jobTitle", "company"], ...LIMITS } as const;
export type CompanyFilterField = (typeof companyFieldFilters.fields)[number];
export type PersonFilterField = (typeof personFieldFilters.fields)[number];

/** One "field:condition:value" entry (the value may hold colons; empty and not_empty have none); null when unreadable. */
export function readFieldFilter<F extends string>(fields: readonly F[], entry: string): { field: F; condition: FieldCondition; value: string } | null {
  const [name, test, ...rest] = entry.split(":");
  const field = fields.find((f) => f === name);
  const condition = CONDITIONS.find((c) => c === test);
  if (!field || !condition) return null;
  if (condition === "empty" || condition === "not_empty") return { field, condition, value: "" };
  const value = rest.join(":").trim();
  return value && value.length <= LIMITS.maxLength && noNul(value) ? { field, condition, value } : null;
}

/** The `f` key: unreadable entries and a field's second one are dropped here, so no consumer of the view sees them. */
const fieldFilters = (fields: readonly string[]) =>
  z
    .array(z.string())
    .max(LIMITS.max)
    .transform((entries) => {
      const kept = new Map<string, string>();
      for (const entry of entries) {
        const r = readFieldFilter(fields, entry);
        if (r && !kept.has(r.field)) kept.set(r.field, r.value ? `${r.field}:${r.condition}:${r.value}` : `${r.field}:${r.condition}`);
      }
      return kept.size ? [...kept.values()] : undefined;
    })
    .optional();

/** Allowed list query keys: the list inputs, saved views (validated on write and read) and the URL parser all use these. */
export const companyViewQuery = z.object({
  q: z.string().trim().max(200).refine(noNul).optional(),
  owner: z.enum(["any", "me", "team"]).default("any"),
  created: z.enum(["any", "7d", "30d", "year"]).default("any"),
  industry: z.string().trim().max(100).refine(noNul).optional(),
  /** Custom field filters, "key:value"; @orbit/core/custom-fields drops the ones no field can match. */
  cf: z.array(z.string().max(120).refine(noNul)).max(CUSTOM_FILTERS_MAX).optional(),
  /** Field filters, "field:condition:value". */
  f: fieldFilters(companyFieldFilters.fields),
  /** "Export selected": narrows the list further, never past the read scope. Unreadable ids find nothing, not everything. Not part of a saved view. */
  ids: z.array(z.uuid()).max(100).catch([]).optional(),
  archived: z.boolean().default(false),
  sort: z.enum(["name", "created"]).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  columns: z.array(z.enum(["domain", "industry", "owner", "created"])).optional(),
});
export const personViewQuery = companyViewQuery.omit({ industry: true, columns: true }).extend({
  company: z.uuid().optional(),
  f: fieldFilters(personFieldFilters.fields),
  columns: z.array(z.enum(["email", "jobTitle", "company", "owner", "created"])).optional(),
});
export type CompanyViewQuery = z.infer<typeof companyViewQuery>;
export type PersonViewQuery = z.infer<typeof personViewQuery>;
