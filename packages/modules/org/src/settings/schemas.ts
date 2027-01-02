import { noNul } from "@orbit/core/contact";
import { z } from "zod";
// Not imported from ../schemas: that file re-exports this one (circular).
const orgNameSchema = z.string().trim().min(1).max(100).refine(noNul);

const zones = new Set<string>(Intl.supportedValuesOf("timeZone"));
const timeZone = z.string().refine((z) => z === "UTC" || zones.has(z), "unknown time zone");
/** The zone a browser reports at signup. Only a suggestion: anything that is not a known zone becomes UTC. */
export const suggestedTimeZone = z.unknown().optional().transform((v) => {
  if (typeof v !== "string") return "UTC";
  try {
    // To the name `supportedValuesOf` uses: browsers say Asia/Kolkata or Asia/Calcutta for the same zone.
    const zone = new Intl.DateTimeFormat("en", { timeZone: v }).resolvedOptions().timeZone;
    return zones.has(zone) ? zone : "UTC";
  } catch {
    return "UTC";
  }
});
const currencyCode = z.string().regex(/^[A-Z]{3}$/, "ISO 4217 code");

export const updateOrganizationInput = z.object({
  name: orgNameSchema.optional(),
  baseCurrency: currencyCode.optional(),
  timeZone: timeZone.optional(),
  fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
});
export type UpdateOrganizationInput = z.input<typeof updateOrganizationInput>;

export const setCurrencyEnabledInput = z.object({ code: currencyCode, enabled: z.boolean() });

export const listTaxRatesInput = z.object({ includeArchived: z.boolean().optional() });

const taxName = z.string().trim().min(1).max(100).refine(noNul);
const taxFields = {
  name: taxName,
  rateBps: z.number().int().min(0).max(100000),
  inclusive: z.boolean(),
  compound: z.boolean(),
  regionTag: z.string().trim().min(1).max(50).refine(noNul).nullable().optional(),
  reverseCharge: z.boolean(),
  category: z.enum(["standard", "zero", "exempt", "out_of_scope"]).nullable().optional(),
  exemptionCode: z.string().trim().min(1).max(50).refine(noNul).nullable().optional(),
};
// Compound inclusive taxes are unsupported by the tax engine (Task 4).
const noCompoundInclusive = (v: { inclusive?: boolean; compound?: boolean }) => !(v.inclusive && v.compound);
const compoundMsg = { message: "inclusive and compound cannot both be true", path: ["compound"] };

export const createTaxRateInput = z.object(taxFields).refine(noCompoundInclusive, compoundMsg);
export type CreateTaxRateInput = z.input<typeof createTaxRateInput>;

export const updateTaxRateInput = z
  .object({ id: z.uuid(), ...z.object(taxFields).partial().shape })
  .refine(noCompoundInclusive, compoundMsg);
export type UpdateTaxRateInput = z.input<typeof updateTaxRateInput>;

export const taxRateIdInput = z.object({ id: z.uuid() });
