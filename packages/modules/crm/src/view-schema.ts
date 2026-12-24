import { z } from "zod";

/** Postgres text cannot hold a NUL byte: reject it here, or the query 500s. */
export const noNul = (s: string) => !s.includes("\u0000");

/** Allowed deal list query keys: the list input and the web URL parser use these. */
export const dealViewQuery = z.object({
  q: z.string().trim().max(200).refine(noNul).optional(),
  owner: z.enum(["any", "me", "team"]).default("any"),
  status: z.enum(["any", "open", "won", "lost"]).default("any"),
  pipeline: z.uuid().optional(),
  stage: z.uuid().optional(),
  company: z.uuid().optional(),
  archived: z.boolean().default(false),
  sort: z.enum(["name", "created"]).default("created"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});
export type DealViewQuery = z.infer<typeof dealViewQuery>;
