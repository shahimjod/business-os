/** Plain rows passed from settings pages (server) to their client views. */
export type TaxRateRow = {
  id: string;
  name: string;
  rateBps: number;
  inclusive: boolean;
  compound: boolean;
  reverseCharge: boolean;
  regionTag: string | null;
  /** Null: not set yet, as on rates from before migration 0024. */
  category: "standard" | "zero" | "exempt" | "out_of_scope" | null;
  exemptionCode: string | null;
};

export const toTaxRateRow = (r: TaxRateRow): TaxRateRow => ({
  id: r.id,
  name: r.name,
  rateBps: r.rateBps,
  inclusive: r.inclusive,
  compound: r.compound,
  reverseCharge: r.reverseCharge,
  regionTag: r.regionTag,
  category: r.category,
  exemptionCode: r.exemptionCode,
});
