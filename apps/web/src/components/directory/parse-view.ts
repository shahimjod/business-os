type Issue = { path: PropertyKey[] };
/** The slice of a zod schema used here (the web app does not depend on zod directly). */
export type ViewSchema<T> = {
  safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: Issue[] } };
  parse(input: unknown): T;
};
type Infer<S> = S extends ViewSchema<infer T> ? T : never;

/** An `f` entry holds free text: its commas are escaped, so the list stays one parameter as `cf` (export and saved views read one value per key). */
const pack = (entry: string) => entry.replace(/[%,]/g, encodeURIComponent);
const unpack = (entry: string) => entry.replace(/%2C|%25/g, decodeURIComponent);

/** URL search params to a valid view: first value of arrays; invalid keys dropped, valid ones kept. */
export function parseView<S extends ViewSchema<unknown>>(
  schema: S,
  searchParams: Record<string, string | string[] | undefined>,
): Infer<S> {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(searchParams)) {
    const first = Array.isArray(v) ? v[0] : v;
    if (first === undefined) continue;
    // Only `archived` is boolean and `columns`, `cf`, `ids` and `f` lists; every other key stays a string ("true" is a valid search).
    raw[k] = k === "archived" && (first === "true" || first === "false") ? first === "true" : k === "columns" || k === "cf" || k === "ids" ? first.split(",").filter(Boolean) : k === "f" ? first.split(",").filter(Boolean).map(unpack) : first;
  }
  const r = schema.safeParse(raw);
  if (r.success) return r.data as Infer<S>;
  const bad = new Set(r.error.issues.map((i) => String(i.path[0])));
  const again = schema.safeParse(Object.fromEntries(Object.entries(raw).filter(([k]) => !bad.has(k))));
  return (again.success ? again.data : schema.parse({})) as Infer<S>;
}

/** Query string (no leading "?") with only the keys that differ from `defaults`. */
export function toSearchParams(view: object, defaults: object): string {
  const d = defaults as Record<string, unknown>;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(view)) {
    if (v === undefined || v === "" || v === d[k]) continue;
    if (Array.isArray(v)) {
      if (v.length) p.set(k, (k === "f" ? v.map(pack) : v).join(","));
    } else p.set(k, String(v));
  }
  return p.toString();
}
