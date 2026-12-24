import { describe, expect, it } from "vitest";
import { diffDeal, type DealValues } from "./deal-form";

const base: DealValues = { name: "Pilot", amount: 10000n, currency: "USD", expectedCloseDate: "2027-01-01", companyId: "c1", personId: null };

describe("diffDeal", () => {
  it("is empty when nothing changed", () => {
    expect(diffDeal(base, { ...base }, base)).toEqual({});
  });

  it("compares with what the form opened with, so a teammate's newer values are not sent back", () => {
    const live = { ...base, name: "Renamed", expectedCloseDate: "2027-03-15", companyId: "c2", personId: "p1" };
    expect(diffDeal(base, { ...base, amount: 4321n }, live)).toEqual({ amount: 4321n });
  });

  it("unlinks with null and clears the date with a blank", () => {
    expect(diffDeal(base, { ...base, companyId: null, expectedCloseDate: "" }, base)).toEqual({ companyId: null, expectedCloseDate: "" });
  });

  it("keeps amount and currency together when a teammate changed one of them meanwhile", () => {
    expect(diffDeal(base, { ...base, amount: 4321n }, { ...base, currency: "JPY" })).toEqual({ amount: 4321n, currency: "USD" });
    expect(diffDeal(base, { ...base, currency: "EUR" }, { ...base, amount: 5n })).toEqual({ amount: 10000n, currency: "EUR" });
  });
});
