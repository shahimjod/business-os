import type { DealFields } from "./actions";

export type DealValues = { name: string; amount: bigint; currency: string; expectedCloseDate: string; companyId: string | null; personId: string | null };

/** Fields the user changed since the form opened (`base`). */
export function diffDeal(base: DealValues, next: DealValues): DealFields {
  const f: DealFields = {};
  if (next.name !== base.name) f.name = next.name;
  if (next.expectedCloseDate !== base.expectedCloseDate) f.expectedCloseDate = next.expectedCloseDate;
  // A link the reader could not see arrives as null and must never be echoed back (null unlinks).
  if (next.companyId !== base.companyId) f.companyId = next.companyId;
  if (next.personId !== base.personId) f.personId = next.personId;
  // Minor units mean nothing without their currency, and a teammate may have changed it unseen: always send the pair.
  if (next.amount !== base.amount || next.currency !== base.currency) {
    f.amount = next.amount;
    f.currency = next.currency;
  }
  return f;
}

/** The currency options of the edit form: a deal may hold one that was disabled since, and it must stay visible. */
export const withDealCurrency = (codes: string[], own: string): string[] => (codes.includes(own) ? codes : [...codes, own]);
