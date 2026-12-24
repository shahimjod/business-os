import { z } from "zod";

/** Postgres text cannot hold a NUL byte: reject it here, or the query 500s. */
const noNul = (s: string) => !s.includes("\u0000");

/** Allowed list query keys: the list inputs, saved views (validated on write and read) and the URL parser all use these. */
export const companyViewQuery = z.object({
  q: z.string().trim().max(200).refine(noNul).optional(),
  owner: z.enum(["any", "me", "team"]).default("any"),
  created: z.enum(["any", "7d", "30d", "year"]).default("any"),
  industry: z.string().trim().max(100).refine(noNul).optional(),
  archived: z.boolean().default(false),
  sort: z.enum(["name", "created"]).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  columns: z.array(z.enum(["domain", "industry", "owner", "created"])).optional(),
});
export const personViewQuery = companyViewQuery.omit({ industry: true, columns: true }).extend({
  company: z.uuid().optional(),
  columns: z.array(z.enum(["email", "jobTitle", "company", "owner", "created"])).optional(),
});
export type CompanyViewQuery = z.infer<typeof companyViewQuery>;
export type PersonViewQuery = z.infer<typeof personViewQuery>;
