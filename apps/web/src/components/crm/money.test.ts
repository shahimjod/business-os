import { describe, expect, it } from "vitest";
import { t } from "@orbit/core/i18n";
import { amountError, misplacedSeparator, formatAmount, formatTotals, fromMinor, toMinor } from "./money";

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
  it.each([["1,50,000", 15000000n], ["12,34,567.50", 123456750n], ["1 50 000", 15000000n], ["1,25,00,000", 1250000000n]])("takes the Indian digit groups in %j", (s, amount) => {
    expect(toMinor(s, "INR")).toEqual({ ok: true, amount });
    expect(misplacedSeparator(`-${s}`)).toBe(false); // a negative number of a custom field
  });
  it.each(["12,50", "1.250,50", "12,5", "1,50", "1,50,000,000", "1,234,50,000", "1,5,000", "1,50,00", "15,0000", "0,50,000", "0,250", "1,2500", ",500", "1,250,00.5", "12, 50"])("refuses the misplaced comma in %j instead of guessing", (s) => {
    expect(toMinor(s, "EUR")).toEqual({ ok: false });
    expect(amountError(s)).toBe(t("errors.amount_comma"));
  });
  it.each(["12 50", "1,50 000", "0 250", "1 250,000", "1,250 000", "12\u00a050", "1  250"])("refuses the misplaced space in %j", (s) => {
    expect(toMinor(s, "EUR")).toEqual({ ok: false });
    expect(amountError(s)).toBe(t("errors.amount_comma"));
  });
  it.each(["1 250.50", "1\u00a0250.50", "1\u202f250.50", " 1250.50 "])("accepts %j", (s) => {
    expect(toMinor(s, "EUR")).toEqual({ ok: true, amount: 125050n });
  });
  it("accepts correct thousands groups", () => {
    expect(toMinor("1,250", "EUR")).toEqual({ ok: true, amount: 125000n });
    expect(toMinor("1,250,000.50", "EUR")).toEqual({ ok: true, amount: 125000050n });
    expect(amountError("abc")).toBe(t("errors.invalid"));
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
