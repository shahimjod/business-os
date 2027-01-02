import { noNul } from "@orbit/core/contact";
import { z } from "zod";
// Not imported from ../schemas: that file re-exports this one (circular).
const orgNameSchema = z.string().trim().min(1).max(100).refine(noNul);

// Node names these zones as they were called before; our Postgres only knows the current names.
// Typed by hand: nothing in Intl gives the current name. The test asks Postgres for every zone offered.
const RENAMED_ZONES = new Map([
  ["Africa/Asmera", "Africa/Asmara"],
  ["America/Buenos_Aires", "America/Argentina/Buenos_Aires"],
  ["America/Catamarca", "America/Argentina/Catamarca"],
  ["America/Cordoba", "America/Argentina/Cordoba"],
  ["America/Godthab", "America/Nuuk"],
  ["America/Indianapolis", "America/Indiana/Indianapolis"],
  ["America/Jujuy", "America/Argentina/Jujuy"],
  ["America/Louisville", "America/Kentucky/Louisville"],
  ["America/Mendoza", "America/Argentina/Mendoza"],
  ["Asia/Calcutta", "Asia/Kolkata"],
  ["Asia/Katmandu", "Asia/Kathmandu"],
  ["Asia/Rangoon", "Asia/Yangon"],
  ["Asia/Saigon", "Asia/Ho_Chi_Minh"],
  ["Atlantic/Faeroe", "Atlantic/Faroe"],
  ["Europe/Kiev", "Europe/Kyiv"],
  ["Pacific/Enderbury", "Pacific/Kanton"],
  ["Pacific/Ponape", "Pacific/Pohnpei"],
  ["Pacific/Truk", "Pacific/Chuuk"],
]);
/** The current name of a zone; organizations may still hold an old one. */
export const currentZoneName = (zone: string) => RENAMED_ZONES.get(zone) ?? zone;

/** Every zone an organization can have, UTC first. */
export const timeZones: string[] = ["UTC", ...[...new Set(Intl.supportedValuesOf("timeZone").map(currentZoneName))].filter((z) => z !== "UTC").sort()];
const zones = new Set(timeZones);
const timeZone = z.string().transform(currentZoneName).refine((z) => zones.has(z), "unknown time zone");
/** The zone a browser reports at signup. Only a suggestion: anything that is not a known zone becomes UTC. */
export const suggestedTimeZone = z.unknown().optional().transform((v) => {
  if (typeof v !== "string") return "UTC";
  try {
    // Aliases and spelling become Node's name first, then the current one.
    const zone = currentZoneName(new Intl.DateTimeFormat("en", { timeZone: v }).resolvedOptions().timeZone);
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
