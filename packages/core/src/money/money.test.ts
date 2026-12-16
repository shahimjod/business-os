import { describe, expect, it } from "vitest";
import { ISO_CURRENCIES } from "@orbit/db";
import {
  addMoney,
  CurrencyMismatchError,
  currencyExponent,
  formatMoney,
  multiplyMoney,
  parseMoney,
  roundDiv,
  UnknownCurrencyError,
} from "./money";

describe("currencyExponent", () => {
  it("agrees with the seed for every ISO code", () => {
    for (const [code, exponent] of ISO_CURRENCIES) expect(currencyExponent(code), code).toBe(exponent);
  });
  it("throws on unknown codes", () => {
    expect(() => currencyExponent("XXX")).toThrow(UnknownCurrencyError);
  });
});

describe("parseMoney", () => {
  it("parses by exponent", () => {
    expect(parseMoney("19.99", "USD").amount).toBe(1999n);
    expect(parseMoney("1500", "JPY").amount).toBe(1500n);
    expect(parseMoney("2.125", "KWD").amount).toBe(2125n);
    expect(parseMoney("5.5", "USD").amount).toBe(550n);
  });
  it("rejects too many decimals and bad input", () => {
    expect(() => parseMoney("1.5", "JPY")).toThrow();
    expect(() => parseMoney("1.999", "USD")).toThrow();
    expect(() => parseMoney("abc", "USD")).toThrow();
    expect(() => parseMoney("", "USD")).toThrow();
    expect(() => parseMoney("1.", "USD")).toThrow();
  });
  it("parses negatives (refunds)", () => {
    expect(parseMoney("-19.99", "USD").amount).toBe(-1999n);
    expect(parseMoney("-0.05", "USD").amount).toBe(-5n);
    expect(parseMoney("-2.125", "KWD").amount).toBe(-2125n);
  });
});

describe("formatMoney", () => {
  it("shows exactly the currency exponent digits", () => {
    expect(formatMoney({ amount: 2125n, currency: "KWD" })).toContain("2.125");
    const jpy = formatMoney({ amount: 1500n, currency: "JPY" });
    expect(jpy).toContain("1,500");
    expect(jpy).not.toContain(".");
    expect(formatMoney({ amount: 1000n, currency: "USD" })).toContain("10.00");
  });
  it("formats negatives", () => {
    expect(formatMoney({ amount: -1999n, currency: "USD" })).toMatch(/-.*19\.99|\(.*19\.99\)/);
    expect(formatMoney({ amount: -5n, currency: "USD" })).toContain("0.05");
  });
  it("does not lose precision on huge amounts", () => {
    expect(formatMoney({ amount: 9_007_199_254_740_993n, currency: "USD" })).toContain("90,071,992,547,409.93");
    expect(formatMoney({ amount: 9_007_199_254_740_993n, currency: "JPY" })).toContain("9,007,199,254,740,993");
  });
});

describe("add / multiply", () => {
  it("rejects mixed currencies", () => {
    expect(() => addMoney({ amount: 1n, currency: "USD" }, { amount: 1n, currency: "EUR" })).toThrow(CurrencyMismatchError);
  });
  it("adds", () => {
    expect(addMoney({ amount: 1n, currency: "USD" }, { amount: 2n, currency: "USD" }).amount).toBe(3n);
  });
  it("multiplies with rounding", () => {
    const usd = (amount: bigint) => ({ amount, currency: "USD" });
    expect(multiplyMoney(usd(5n), { num: 1n, den: 2n }).amount).toBe(2n); // 2.5 half_even
    expect(multiplyMoney(usd(5n), { num: 1n, den: 2n }, "half_up").amount).toBe(3n);
    expect(multiplyMoney(usd(7n), { num: 1n, den: 2n }).amount).toBe(4n); // 3.5 half_even
    expect(multiplyMoney(usd(-5n), { num: 1n, den: 2n }).amount).toBe(-2n);
    expect(multiplyMoney(usd(-5n), { num: 1n, den: 2n }, "half_up").amount).toBe(-3n);
    expect(multiplyMoney(usd(5n), { num: -1n, den: -2n }).amount).toBe(2n);
  });
  it("roundDiv handles non-ties and negatives", () => {
    expect(roundDiv(7n, 3n, "half_even")).toBe(2n);
    expect(roundDiv(-7n, 3n, "half_even")).toBe(-2n);
    expect(roundDiv(-8n, 3n, "half_up")).toBe(-3n);
    expect(roundDiv(-25n, 10n, "half_even")).toBe(-2n);
    expect(roundDiv(-35n, 10n, "half_even")).toBe(-4n);
    expect(() => roundDiv(1n, 0n, "half_up")).toThrow();
  });
});
