import { sql, type Column, type SQL } from "drizzle-orm";
import { z } from "zod";
import { currencyExponent } from "../money/money";
import type { FieldDefinitionLike, FieldType } from "./types";

export type FilterDefinition = Pick<FieldDefinitionLike, "key" | "type" | "options"> & { archivedAt?: Date | null };
/** `entry` is the "key:value" text; `match` the jsonb a record's custom fields must contain. */
export type CustomFieldFilter = { entry: string; match: Record<string, unknown> };

const date = z.iso.date();
const isCurrency = (code: string) => {
  try {
    currencyExponent(code);
    return true;
  } catch {
    return false;
  }
};

/** The stored form of a filter value, or undefined when no record could match it. */
function stored(def: FilterDefinition, value: string): unknown {
  // An archived option still counts: records keep it.
  const isOption = () => (def.options?.options ?? []).some((o) => o.value === value);
  const types: Partial<Record<FieldType, () => unknown>> = {
    select: () => (isOption() ? value : undefined),
    multi_select: () => (isOption() ? [value] : undefined),
    boolean: () => (value === "true" ? true : value === "false" ? false : undefined),
    date: () => (date.safeParse(value).success ? value : undefined),
    number: () => (/^-?\d+(\.\d+)?$/.test(value) && Math.abs(Number(value)) <= Number.MAX_SAFE_INTEGER ? Number(value) : undefined),
    // "CUR:minor units"
    money: () => {
      const m = /^([A-Z]{3}):(-?\d{1,18})$/.exec(value);
      return m && isCurrency(m[1]!) ? { amount: BigInt(m[2]!).toString(), currency: m[1] } : undefined;
    },
  };
  return types[def.type]?.();
}

/**
 * The usable entries of a "key:value" list from a URL or a saved view (both untrusted). Entries naming an unknown,
 * archived or unsupported field, an unknown option or an unreadable value are dropped, so they are never shown as active.
 * One entry per field, the last usable one: the panel shows one value.
 */
export function customFieldFilters(defs: readonly FilterDefinition[], entries: readonly string[] | undefined): CustomFieldFilter[] {
  const byKey = new Map(defs.filter((d) => !d.archivedAt).map((d) => [d.key, d]));
  const out = new Map<string, CustomFieldFilter>();
  for (const entry of entries ?? []) {
    const at = entry.indexOf(":");
    const def = at > 0 ? byKey.get(entry.slice(0, at)) : undefined;
    const value = def ? stored(def, entry.slice(at + 1)) : undefined;
    if (value === undefined) continue;
    out.delete(def!.key);
    out.set(def!.key, { entry, match: { [def!.key]: value } });
  }
  return [...out.values()];
}

/** One containment condition per entry, with the value bound as a parameter. AND them with the caller's read scope. */
export const customFieldConditions = (column: Column, defs: readonly FilterDefinition[], entries: readonly string[] | undefined): SQL[] =>
  customFieldFilters(defs, entries).map((f) => sql`${column} @> ${JSON.stringify(f.match)}::jsonb`);
