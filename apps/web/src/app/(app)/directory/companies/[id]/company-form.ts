export type CompanyForm = {
  name: string;
  domain: string;
  website: string;
  phone: string;
  industry: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
};

type Address = { line1?: string; line2?: string; city?: string; region?: string; postalCode?: string; country?: string };
type Row = { name: string; domain: string | null; website: string | null; phone: string | null; industry: string | null; address: Address | null };

export const formFromRow = (r: Row): CompanyForm => ({
  name: r.name,
  domain: r.domain ?? "",
  website: r.website ?? "",
  phone: r.phone ?? "",
  industry: r.industry ?? "",
  line1: r.address?.line1 ?? "",
  line2: r.address?.line2 ?? "",
  city: r.address?.city ?? "",
  region: r.address?.region ?? "",
  postalCode: r.address?.postalCode ?? "",
  country: r.address?.country ?? "",
});

const ADDRESS_KEYS = ["line1", "line2", "city", "region", "postalCode", "country"] as const;

/** Only the fields the user changed (trimmed); blank text becomes null, an all-blank address becomes null. Empty object = nothing to save. */
export function diffCompany(initial: CompanyForm, next: CompanyForm): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const name = next.name.trim();
  if (name !== initial.name.trim()) out.name = name;
  for (const k of ["domain", "website", "phone", "industry"] as const) {
    if (next[k].trim() !== initial[k].trim()) out[k] = next[k].trim() || null;
  }
  if (ADDRESS_KEYS.some((k) => next[k].trim() !== initial[k].trim())) {
    const address = Object.fromEntries(ADDRESS_KEYS.map((k) => [k, next[k].trim()]).filter(([, v]) => v));
    out.address = Object.keys(address).length ? address : null;
  }
  return out;
}

/** A field error the form cannot show next to a field must be reported another way (a toast). */
export const hasUnplacedError = (errors: Record<string, string> | undefined, placed: readonly string[]) =>
  Object.keys(errors ?? {}).some((k) => !placed.includes(k));
