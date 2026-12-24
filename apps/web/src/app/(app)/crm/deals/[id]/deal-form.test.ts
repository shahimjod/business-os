import { describe, expect, it } from "vitest";
import { diffDeal, withDealCurrency, type DealValues } from "./deal-form";

const base: DealValues = { name: "Pilot", amount: 10000n, currency: "USD", expectedCloseDate: "2027-01-01", companyId: "c1", personId: null };

describe("diffDeal", () => {
  it("is empty when nothing changed", () => {
    expect(diffDeal(base, { ...base })).toEqual({});
  });

  it("sends only the fields the user changed, so a teammate's newer values are not sent back", () => {
    expect(diffDeal(base, { ...base, name: "Renamed" })).toEqual({ name: "Renamed" });
  });

  it("unlinks with null and clears the date with a blank", () => {
    expect(diffDeal(base, { ...base, companyId: null, expectedCloseDate: "" })).toEqual({ companyId: null, expectedCloseDate: "" });
  });

  it("always sends amount and currency together, since the page may not know a teammate changed one", () => {
    expect(diffDeal(base, { ...base, amount: 4321n })).toEqual({ amount: 4321n, currency: "USD" });
    expect(diffDeal(base, { ...base, currency: "EUR" })).toEqual({ amount: 10000n, currency: "EUR" });
  });
});

describe("withDealCurrency", () => {
  it("adds the deal's own currency when the enabled list no longer has it, once", () => {
    expect(withDealCurrency(["USD"], "JPY")).toEqual(["USD", "JPY"]);
    expect(withDealCurrency(["USD", "JPY"], "JPY")).toEqual(["USD", "JPY"]);
  });
});
