export type ViewListModule = "companies" | "people";
export const VIEW_MODULE = { companies: "directory.company", people: "directory.person" } as const;

/** Server-action input is untrusted: only own keys count, so "constructor" or "__proto__" never resolve. */
export const resolveViewModule = (m: unknown): ViewListModule | null =>
  typeof m === "string" && Object.hasOwn(VIEW_MODULE, m) ? (m as ViewListModule) : null;
