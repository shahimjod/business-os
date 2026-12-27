import { noNul } from "@orbit/core/contact";
import { CUSTOM_FILTERS_MAX } from "@orbit/core/custom-fields/limits";
import { z } from "zod";

/** Allowed list query keys: the list inputs, saved views (validated on write and read) and the URL parser all use these. */
export const companyViewQuery = z.object({
  q: z.string().trim().max(200).refine(noNul).optional(),
  owner: z.enum(["any", "me", "team"]).default("any"),
  created: z.enum(["any", "7d", "30d", "year"]).default("any"),
  industry: z.string().trim().max(100).refine(noNul).optional(),
  /** Custom field filters, "key:value"; @orbit/core/custom-fields drops the ones no field can match. */
  cf: z.array(z.string().max(120).refine(noNul)).max(CUSTOM_FILTERS_MAX).optional(),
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
