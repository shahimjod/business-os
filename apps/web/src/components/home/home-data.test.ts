import { describe, expect, it } from "vitest";
import { averageOf, currenciesOf, growth, homeMoney, otherTotals, parseChoices, runningTotals, shortMoney, sumTotals, totalIn, DEFAULT_CHOICES } from "./home-data";

const inr = (amount: bigint) => ({ currency: "INR", amount });
const usd = (amount: bigint) => ({ currency: "USD", amount });

describe("money", () => {
  it("shows Indian grouping for rupees and no decimals for whole amounts", () => {
    expect(homeMoney(124500000n, "INR")).toBe("₹12,45,000");
    expect(homeMoney(124500050n, "INR")).toBe("₹12,45,000.50");
    expect(homeMoney(-500000n, "USD")).toBe("-$5,000");
    expect(homeMoney(1500n, "JPY")).toBe("¥1,500");
    expect(homeMoney(0n, "INR")).toBe("₹0");
  });
  it("shortens axis values", () => {
    expect(shortMoney(40000000, "INR")).toBe("₹4L");
    expect(shortMoney(1250000, "USD")).toBe("$12.5K");
  });
  it("sums per currency and never across", () => {
    const totals = sumTotals([[inr(100n), usd(5n)], [inr(20n)], []]);
    expect(totals).toEqual([inr(120n), usd(5n)]);
    expect(totalIn(totals, "INR")).toBe(120n);
    expect(totalIn(totals, "EUR")).toBe(0n);
    expect(otherTotals(totals, "INR")).toBe("$0.05");
    expect(otherTotals([inr(1n), usd(0n)], "INR")).toBe(""); // nothing to say about zero
  });
  it("offers the base currency first, then the others by code; always at least the base", () => {
    expect(currenciesOf("INR", [[usd(1n)], [inr(1n)], [{ currency: "AED", amount: 1n }]])).toEqual(["INR", "AED", "USD"]);
    expect(currenciesOf("INR", [[usd(1n)]])).toEqual(["USD"]); // no deal in the base currency: a zero card would mislead
    expect(currenciesOf("INR", [])).toEqual(["INR"]);
  });
});

describe("figures", () => {
  it("compares with last month, and has no percentage without one", () => {
    expect(growth(390n, 275n)).toBe(42);
    expect(growth(100n, 200n)).toBe(-50);
    expect(growth(100n, 100n)).toBe(0);
    expect(growth(100n, 0n)).toBeNull();
  });
  it("adds up month by month and averages all months, empty ones too", () => {
    expect(runningTotals([10n, 0n, 5n])).toEqual([10n, 10n, 15n]);
    expect(averageOf([10n, 0n, 5n])).toBe(5n);
    expect(averageOf([])).toBe(0n);
  });
});

describe("parseChoices", () => {
  it("reads what was stored", () => {
    const c = { ...DEFAULT_CHOICES, won: "bars", average: true, shown: ["owners"] };
    expect(parseChoices(JSON.stringify(c))).toEqual(c);
  });
  it.each([null, "", "{", "[]", "5", '{"won":"pie3d","shown":"all","average":"yes"}'])("falls back to the defaults for %s", (raw) => expect(parseChoices(raw)).toEqual(DEFAULT_CHOICES));
  it("drops unknown charts but keeps an empty choice", () => {
    expect(parseChoices('{"shown":["stages","sales"]}').shown).toEqual(["stages"]);
    expect(parseChoices('{"shown":[]}').shown).toEqual([]);
  });
});
