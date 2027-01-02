import { noNul } from "@orbit/core/contact";
import { z } from "zod";
import { suggestedTimeZone } from "./settings/schemas";

export const orgNameSchema = z.string().trim().min(1).max(100).refine(noNul);

export const createOrganizationInput = z.object({
  userId: z.string().min(1).refine(noNul),
  name: orgNameSchema,
  timeZone: suggestedTimeZone,
});
export type CreateOrganizationInput = z.input<typeof createOrganizationInput>;

export * from "./members/schemas";
export * from "./settings/schemas";
