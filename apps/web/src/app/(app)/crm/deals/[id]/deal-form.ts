import type { DealFields } from "./actions";

export type DealValues = { name: string; amount: bigint; currency: string; expectedCloseDate: string; companyId: string | null; personId: string | null };

/** Fields the user changed since the form opened (`base`). `live` is the newest server state the page knows. */
export function diffDeal(base: DealValues, next: DealValues, live: Pick<DealValues, "amount" | "currency">): DealFields {
  const f: DealFields = {};
  if (next.name !== base.name) f.name = next.name;
  if (next.amount !== base.amount) f.amount = next.amount;
  if (next.currency !== base.currency) f.currency = next.currency;
  if (next.expectedCloseDate !== base.expectedCloseDate) f.expectedCloseDate = next.expectedCloseDate;
  // A link the reader could not see arrives as null and must never be echoed back (null unlinks).
  if (next.companyId !== base.companyId) f.companyId = next.companyId;
  if (next.personId !== base.personId) f.personId = next.personId;
  // Minor units mean nothing without their currency: if a teammate moved either one, send the user's pair.
  if ((f.amount !== undefined || f.currency !== undefined) && (live.amount !== base.amount || live.currency !== base.currency)) {
    f.amount = next.amount;
    f.currency = next.currency;
  }
  return f;
}
