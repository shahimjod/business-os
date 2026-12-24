import { describe, expect, it } from "vitest";
import { amountSchema, closeDealInput, createDealInput, currencySchema, updateDealInput } from "../src/deal-schemas";

describe("amountSchema", () => {
  it.each([
    ["0", 0n],
    ["125000", 125000n],
    [125000n, 125000n],
    ["999999999999999", 999999999999999n],
  ])("accepts %s", (raw, want) => expect(amountSchema.parse(raw)).toBe(want));

  it.each(["-5", "1.5", "1.234", "1e5", " ", "", "1000000000000000", "0012345678901234", -1n, 10n ** 15n, 5])("rejects %s", (raw) =>
    expect(amountSchema.safeParse(raw).success).toBe(false),
  );
});

describe("deal inputs", () => {
  it("currency trims and uppercases; rejects non-codes", () => {
    expect(currencySchema.parse(" usd ")).toBe("USD");
    expect(currencySchema.safeParse("US").success).toBe(false);
  });

  it("update strips stageId and status", () => {
    const r = updateDealInput.parse({ id: "0190b3a8-7f6e-7c3a-9a0b-1c2d3e4f5a6b", stageId: "x", status: "won", name: " N " });
    expect(r).toEqual({ id: "0190b3a8-7f6e-7c3a-9a0b-1c2d3e4f5a6b", name: "N" });
  });
});

describe("NUL characters", () => {
  const id = "0190f100-0000-7000-8000-00000000000a";
  it("are rejected in the name, owner id and lost reason", () => {
    expect(createDealInput.safeParse({ name: "a\u0000b" }).success).toBe(false);
    expect(updateDealInput.safeParse({ id, name: "a\u0000b" }).success).toBe(false);
    expect(updateDealInput.safeParse({ id, ownerId: "a\u0000b" }).success).toBe(false);
    expect(closeDealInput.safeParse({ id, expectedStageId: id, lostReason: "a\u0000b" }).success).toBe(false);
  });
});

it("refuses a close date in year 0, which Postgres cannot store", () => {
  expect(createDealInput.safeParse({ name: "a", expectedCloseDate: "0000-01-01" }).success).toBe(false);
  expect(createDealInput.safeParse({ name: "a", expectedCloseDate: "2027-01-20" }).success).toBe(true);
});
