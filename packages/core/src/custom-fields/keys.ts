const MAX = 50;

/** Lower snake case key from a label, unique among existingKeys ("tier", "tier_2", ...). Used for field keys and option values. */
export function toFieldKey(label: string, existingKeys: readonly string[]): string {
  let base = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!base) base = "field";
  if (/^\d/.test(base)) base = `f_${base}`;
  base = base.slice(0, MAX).replace(/_+$/, "");
  const taken = new Set(existingKeys);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `_${n}`;
    const key = `${base.slice(0, MAX - suffix.length).replace(/_+$/, "")}${suffix}`;
    if (!taken.has(key)) return key;
  }
}
