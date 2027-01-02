import type { ComboboxOption } from "@orbit/ui";

/** `company`: the person's company, only when the caller may read it. */
export type PersonOption = ComboboxOption & { company?: ComboboxOption };
/** What the caller may create from a deal's Company and Person fields. */
export type CreateLinks = { company: boolean; person: boolean };

/** Reading is needed too: a new record the caller cannot read could not be linked. */
export const createLinks = (can: (permission: string) => boolean): CreateLinks => ({
  company: can("directory.company.create") && can("directory.company.read"),
  person: can("directory.person.create") && can("directory.person.read"),
});

const CREATE = "create:";

/** Search results plus a last entry that creates the typed name; `label` is null without the right to create. `unique`: not when a result has that name. */
export function withCreate(found: ComboboxOption[], query: string, label: ((name: string) => string) | null, unique = false): ComboboxOption[] {
  const name = query.trim();
  if (!label || !name || (unique && found.some((o) => o.label.toLowerCase() === name.toLowerCase()))) return found;
  return [...found, { value: CREATE + name, label: label(name), action: true }];
}

/** The create requests of one form. An answer counts only while its request is the newest choice of its field. */
export function createRequests() {
  const newest: Record<"company" | "person", string | null> = { company: null, person: null };
  const running = new Set<string>();
  return {
    /** An existing record, or none, was chosen: earlier answers of this field are late. */
    choose(kind: "company" | "person") {
      newest[kind] = null;
    },
    /** Null while the same name is being created already: no second record, but that answer is wanted (again). */
    start(kind: "company" | "person", name: string): { counts(): boolean; end(): void } | null {
      const key = `${kind}:${name.trim().toLowerCase()}`;
      newest[kind] = key;
      if (running.has(key)) return null;
      running.add(key);
      return { counts: () => newest[kind] === key, end: () => void running.delete(key) };
    },
    busy: () => running.size > 0,
    drop() {
      newest.company = newest.person = null;
    },
  };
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
