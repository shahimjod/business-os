import { describe, expect, it } from "vitest";
import { formatAmount, formatTotals, fromMinor, toMinor } from "./money";

describe("toMinor", () => {
  it("parses thousands separators and decimals", () => {
    expect(toMinor("12,500.50", "USD")).toEqual({ ok: true, amount: 1250050n });
    expect(toMinor(" 1 000 ", "USD")).toEqual({ ok: true, amount: 100000n });
  });
  it("respects the currency exponent", () => {
    expect(toMinor("100", "JPY")).toEqual({ ok: true, amount: 100n });
    expect(toMinor("1.5", "JPY")).toEqual({ ok: false });
  });
  it.each(["1.005", "-1", "1e3", "", " ", "10000000000000", "abc"])("rejects %j", (s) => {
    expect(toMinor(s, "USD")).toEqual({ ok: false });
  });
  it("rejects an unknown currency", () => {
    expect(toMinor("1", "XXQ")).toEqual({ ok: false });
  });
});

describe("format", () => {
  it("formats totals per currency", () => {
    const s = formatTotals([{ currency: "EUR", amount: 4000n }, { currency: "USD", amount: 35000n }], "en-US");
    expect(s).toContain("€40.00");
    expect(s).toContain("$350.00");
    expect(formatTotals([])).toBe("");
  });
  it("keeps full precision", () => {
    expect(formatAmount(999999999999999n, "USD", "en-US")).toBe("$9,999,999,999,999.99");
  });
});

describe("fromMinor", () => {
  it("round-trips through toMinor", () => {
    expect(fromMinor(1250050n, "USD")).toBe("12500.50");
    expect(fromMinor(5n, "USD")).toBe("0.05");
    expect(fromMinor(100n, "JPY")).toBe("100");
    expect(toMinor(fromMinor(999999999999999n, "USD"), "USD")).toEqual({ ok: true, amount: 999999999999999n });
  });
});
