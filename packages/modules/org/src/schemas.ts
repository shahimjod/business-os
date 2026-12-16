import { z } from "zod";

export const orgNameSchema = z.string().trim().min(1).max(100);

export const createOrganizationInput = z.object({
  userId: z.string().min(1),
  name: orgNameSchema,
});
export type CreateOrganizationInput = z.input<typeof createOrganizationInput>;

export * from "./members/schemas";
export * from "./settings/schemas";
