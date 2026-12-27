import { noNul } from "@orbit/core/contact";
import { CUSTOM_FILTERS_MAX } from "@orbit/core/custom-fields/limits";
import { z } from "zod";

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
  /** Custom field filters as "key:value"; entries that match no active field are ignored. */
  cf: z.array(z.string().max(120).refine(noNul)).max(CUSTOM_FILTERS_MAX).optional(),
});
export type DealViewQuery = z.infer<typeof dealViewQuery>;
