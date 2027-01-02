import type { ComboboxOption } from "@orbit/ui";

/** `company`: the person's company, only when the caller may read it. */
export type PersonOption = ComboboxOption & { company?: ComboboxOption };
/** What the caller may create from a deal's Company and Person fields. */
export type CreateLinks = { company: boolean; person: boolean };

const CREATE = "create:";

/** Search results plus a last entry that creates the typed name; `label` is null without the right to create. */
export function withCreate(found: ComboboxOption[], query: string, label: ((name: string) => string) | null): ComboboxOption[] {
  const name = query.trim();
  return label && name ? [...found, { value: CREATE + name, label: label(name) }] : found;
}

/** The name to create, or null for an existing record. */
export const createName = (o: ComboboxOption): string | null => (o.value.startsWith(CREATE) ? o.value.slice(CREATE.length) : null);

/** "Mary Ann Lee": the last word is the last name. */
export function nameParts(name: string): { firstName: string; lastName: string } {
  const words = name.trim().split(/\s+/);
  const lastName = words.length > 1 ? words.pop()! : "";
  return { firstName: words.join(" "), lastName };
}

/** The company a chosen person brings along: only into an empty field. `hidden`: one is linked that the caller may not see. */
export const companyToFill = (person: PersonOption | null, current: ComboboxOption | null, hidden: boolean): ComboboxOption | null =>
  current || hidden ? null : (person?.company ?? null);

/** Dates as YYYY-MM-DD; `today` is the organization's date. */
export const isPastDue = (closeDate: string | null, open: boolean, today: string): boolean => open && !!closeDate && closeDate < today;
