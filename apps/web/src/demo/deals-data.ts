// Deterministic demo deals for the default "Sales" pipeline. No randomness: amounts are fixed minor units (cents).
import type { DemoRole } from "./data";

/** Stage index into the default pipeline: 0 Lead, 1 Qualified, 2 Proposal, 3 Negotiation, 4 Won, 5 Lost. */
export type DemoDeal = {
  name: string;
  amount: bigint;
  /** Omitted: tenant base currency. */
  currency?: string;
  owner: Exclude<DemoRole, "viewer">;
  /** Index into COMPANIES (never an archived one). */
  company: number;
  /** Index into personAt() (never an archived one); the person works at `company` when possible. */
  person: number;
  stage: 0 | 1 | 2 | 3 | 4 | 5;
  /** Days from the seed date; within +-60. */
  closeInDays: number;
  lostReason?: string;
  archive?: boolean;
};

export const DEALS: DemoDeal[] = [
  { name: "Fleet routing platform", amount: 4_800_000n, owner: "owner", company: 0, person: 0, stage: 0, closeInDays: 55 },
  { name: "Cold-chain monitoring pilot", amount: 150_000n, owner: "admin", company: 1, person: 1, stage: 0, closeInDays: 48 },
  { name: "Developer tooling licences", amount: 920_000n, owner: "member", company: 2, person: 2, stage: 0, closeInDays: 40 },
  { name: "Clinic scheduling rollout", amount: 2_250_000n, owner: "owner", company: 3, person: 3, stage: 0, closeInDays: 60 },
  { name: "Solar monitoring suite", amount: 3_600_000n, currency: "EUR", owner: "admin", company: 4, person: 4, stage: 0, closeInDays: 35 },
  { name: "Seafood traceability", amount: 1_800_000n, currency: "EUR", owner: "member", company: 5, person: 35, stage: 1, closeInDays: 30 },
  { name: "Site safety reporting", amount: 6_400_000n, owner: "owner", company: 6, person: 6, stage: 1, closeInDays: 28 },
  { name: "Lab inventory system", amount: 11_000_000n, owner: "admin", company: 7, person: 7, stage: 1, closeInDays: 33 },
  { name: "Access control upgrade", amount: 2_700_000n, owner: "member", company: 8, person: 8, stage: 1, closeInDays: 25 },
  { name: "Omnichannel storefront", amount: 7_500_000n, owner: "owner", company: 9, person: 9, stage: 2, closeInDays: 20 },
  { name: "Maintenance planning", amount: 18_000_000n, owner: "admin", company: 10, person: 10, stage: 2, closeInDays: 24 },
  { name: "Ad campaign reporting", amount: 1_200_000n, owner: "member", company: 11, person: 11, stage: 2, closeInDays: 15 },
  { name: "Core banking integrations", amount: 14_500_000n, owner: "owner", company: 12, person: 12, stage: 2, closeInDays: 27 },
  { name: "Platform migration", amount: 9_800_000n, currency: "EUR", owner: "admin", company: 13, person: 13, stage: 3, closeInDays: 10 },
  { name: "Property ops suite", amount: 5_200_000n, owner: "member", company: 14, person: 14, stage: 3, closeInDays: 12 },
  { name: "Claims workflow", amount: 8_300_000n, owner: "owner", company: 15, person: 15, stage: 3, closeInDays: 7 },
  { name: "Shop-floor analytics", amount: 12_600_000n, owner: "admin", company: 16, person: 16, stage: 3, closeInDays: 14 },
  { name: "Campus learning portal", amount: 4_200_000n, owner: "owner", company: 17, person: 17, stage: 4, closeInDays: -10 },
  { name: "Retail POS refresh", amount: 6_900_000n, owner: "member", company: 18, person: 18, stage: 4, closeInDays: -25 },
  { name: "Network billing", amount: 2_400_000n, currency: "EUR", owner: "admin", company: 19, person: 19, stage: 4, closeInDays: -40 },
  { name: "Design asset manager", amount: 1_500_000n, owner: "member", company: 20, person: 20, stage: 5, closeInDays: -15, lostReason: "Chose a competitor" },
  { name: "Compliance archive", amount: 16_000_000n, owner: "owner", company: 21, person: 21, stage: 5, closeInDays: -30, lostReason: "Budget cut" },
  { name: "Advisory CRM", amount: 150_000n, owner: "admin", company: 22, person: 22, stage: 0, closeInDays: -5, archive: true },
];
