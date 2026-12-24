import { z } from "zod";
import { dealViewQuery, noNul } from "./view-schema";

export const AMOUNT_MAX = 999_999_999_999_999n; // 10^15 - 1, matches deals_amount_chk

/** Minor units: a bigint, or a string of 1..15 digits. No sign, decimals, exponent or blanks. */
export const amountSchema = z
  .union([z.bigint(), z.string().regex(/^\d{1,15}$/, "amount must be whole minor units")])
  .transform((v) => (typeof v === "bigint" ? v : BigInt(v)))
  .refine((v) => v >= 0n && v <= AMOUNT_MAX, "amount must be between 0 and 999999999999999");

export const currencySchema = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "ISO 4217 currency code");

/** Optional nullable field: blank strings become null, undefined means "leave unchanged" on update. */
const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), s.nullable().optional());

const name = z.string().trim().min(1).max(200).refine(noNul);
const links = {
  companyId: opt(z.uuid()),
  personId: opt(z.uuid()),
  expectedCloseDate: opt(z.iso.date()),
};

export const createDealInput = z.object({
  name,
  amount: amountSchema.default(0n),
  currency: currencySchema.optional(), // default: tenant base currency
  pipelineId: z.uuid().optional(), // default: the default pipeline, else the first active one
  stageId: z.uuid().optional(), // default: first open stage
  ...links,
});

/** No stageId or status: stage changes go through moveDealStage / markDealWon / markDealLost only. */
export const updateDealInput = z.object({
  id: z.uuid(),
  name: name.optional(),
  amount: amountSchema.optional(),
  currency: currencySchema.optional(),
  ...links,
  ownerId: z.string().trim().min(1).max(200).refine(noNul).optional(),
});

const lostReason = z.string().trim().max(500).refine(noNul).optional();
export const moveStageInput = z.object({ id: z.uuid(), toStageId: z.uuid(), expectedStageId: z.uuid(), lostReason });
export const closeDealInput = z.object({ id: z.uuid(), expectedStageId: z.uuid(), lostReason });
export const dealIdInput = z.object({ id: z.uuid() });
export const listDealsInput = dealViewQuery.extend({ cursor: z.string().max(1000).optional(), limit: z.number().int().min(1).max(100).default(50) });
