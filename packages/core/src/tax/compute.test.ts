import { describe, expect, it } from "vitest";
import { CurrencyMismatchError } from "../money/money";
import { computeDocument, computeLine, type TaxRate, type Totals } from "./compute";

const usd = (amount: bigint) => ({ amount, currency: "USD" });
const one = { num: 1n, den: 1n };
const vat20: TaxRate = { id: "vat", rateBps: 2000, inclusive: false, compound: false };

describe("computeLine", () => {
  it("exclusive 20%", () => {
    const t = computeLine({ unitPrice: usd(1000n), quantity: { num: 3n, den: 1n }, taxes: [vat20] });
    expect([t.net.amount, t.tax.amount, t.gross.amount]).toEqual([3000n, 600n, 3600n]);
    expect(t.taxByRate.vat?.amount).toBe(600n);
  });
  it("inclusive 20%", () => {
    const t = computeLine({ unitPrice: usd(1200n), quantity: one, taxes: [{ ...vat20, inclusive: true }] });
    expect([t.gross.amount, t.net.amount, t.tax.amount]).toEqual([1200n, 1000n, 200n]);
  });
  it("inclusive rounds tax and keeps net + tax == gross", () => {
    const t = computeLine({ unitPrice: usd(1000n), quantity: one, taxes: [{ ...vat20, inclusive: true }] });
    expect(t.tax.amount).toBe(167n); // 166.67
    expect(t.net.amount + t.tax.amount).toBe(t.gross.amount);
  });
  it("compound", () => {
    const t = computeLine({
      unitPrice: usd(10000n),
      quantity: one,
      taxes: [
        { id: "a", rateBps: 1000, inclusive: false, compound: false },
        { id: "b", rateBps: 500, inclusive: false, compound: true },
      ],
    });
    expect(t.taxByRate.a?.amount).toBe(1000n);
    expect(t.taxByRate.b?.amount).toBe(550n);
    expect(t.tax.amount).toBe(1550n);
    expect(t.gross.amount).toBe(11550n);
  });
  it("inclusive compound inverts exactly", () => {
    const t = computeLine({
      unitPrice: usd(11550n),
      quantity: one,
      taxes: [
        { id: "a", rateBps: 1000, inclusive: true, compound: false },
        { id: "b", rateBps: 500, inclusive: true, compound: true },
      ],
    });
    expect([t.net.amount, t.taxByRate.a?.amount, t.taxByRate.b?.amount]).toEqual([10000n, 1000n, 550n]);
  });
  it("fractional rate 7.5%", () => {
    const t = computeLine({ unitPrice: usd(10000n), quantity: one, taxes: [{ ...vat20, rateBps: 750 }] });
    expect(t.tax.amount).toBe(750n);
  });
  it("mixed inclusive and exclusive throws", () => {
    expect(() =>
      computeLine({ unitPrice: usd(100n), quantity: one, taxes: [vat20, { ...vat20, id: "x", inclusive: true }] }),
    ).toThrow(/inclusive/i);
  });
  it("no taxes", () => {
    const t = computeLine({ unitPrice: usd(100n), quantity: one, taxes: [] });
    expect([t.net.amount, t.tax.amount, t.gross.amount]).toEqual([100n, 0n, 100n]);
  });
  it("negative (refund) line rounds symmetrically", () => {
    const t = computeLine({ unitPrice: usd(-10n), quantity: one, taxes: [{ ...vat20, rateBps: 750 }] });
    expect(t.tax.amount).toBe(-1n); // -0.75 -> -1
    const h = computeLine({ unitPrice: usd(-10n), quantity: one, taxes: [{ ...vat20, rateBps: 250 }] });
    expect(h.tax.amount).toBe(0n); // -0.25 -> 0
  });
  it("JPY has no minor digits", () => {
    const t = computeLine({ unitPrice: { amount: 1500n, currency: "JPY" }, quantity: one, taxes: [{ ...vat20, rateBps: 1000 }] });
    expect([t.net.amount, t.tax.amount, t.gross.amount]).toEqual([1500n, 150n, 1650n]);
  });
});

describe("computeDocument rounding modes", () => {
  const line = { unitPrice: usd(10n), quantity: one, taxes: [{ ...vat20, rateBps: 750 }] };
  it("per_line vs per_document", () => {
    expect(computeDocument([line, line, line], "per_line").tax.amount).toBe(3n);
    const d = computeDocument([line, line, line], "per_document");
    expect(d.tax.amount).toBe(2n);
    expect(d.net.amount).toBe(30n);
    expect(d.gross.amount).toBe(32n);
  });
  it("net + tax == gross in inclusive documents", () => {
    const inc = { unitPrice: usd(10n), quantity: one, taxes: [{ ...vat20, inclusive: true }] };
    for (const mode of ["per_line", "per_document"] as const) {
      const d = computeDocument([inc, inc, inc], mode);
      expect(d.net.amount + d.tax.amount).toBe(d.gross.amount);
      expect(d.gross.amount).toBe(30n);
    }
  });
  it("rejects mixed currencies and empty documents", () => {
    expect(() => computeDocument([line, { ...line, unitPrice: { amount: 1n, currency: "EUR" } }], "per_line")).toThrow(CurrencyMismatchError);
    expect(() => computeDocument([], "per_line")).toThrow();
  });
});

describe("half-up rounding, tax once per rate (D7)", () => {
  const rate = (rateBps: number, id = "vat"): TaxRate => ({ ...vat20, id, rateBps });
  const line = (amount: bigint, rateBps: number, quantity = one, currency = "USD") => ({
    unitPrice: { amount, currency },
    quantity,
    taxes: [rate(rateBps, `vat${rateBps}`)],
  });
  const amounts = (t: Totals) => [t.net.amount, t.tax.amount, t.gross.amount];

  it("rounds half up", () => {
    expect(computeLine(line(50n, 500)).tax.amount).toBe(3n); // 2.5
    expect(computeLine(line(-50n, 500)).tax.amount).toBe(-3n);
  });
  it("calculates tax from rounded line amounts", () => {
    const l = line(33n, 1000, { num: 3n, den: 2n }); // 49.5 -> 50
    expect(amounts(computeDocument([l, l], "per_document"))).toEqual([100n, 10n, 110n]);
  });
  it("rounds tax once per rate", () => {
    const l = line(10n, 1500);
    expect(amounts(computeDocument([l, l, l], "per_document"))).toEqual([30n, 5n, 35n]); // 4.5
    expect(computeDocument([l, l, l], "per_line").tax.amount).toBe(6n);
  });
  it("two rates", () => {
    const d = computeDocument([line(500000n, 1500), line(90000n, 1500), line(300000n, 0)], "per_document");
    expect(amounts(d)).toEqual([890000n, 88500n, 978500n]);
    expect([d.taxByRate.vat1500?.amount, d.taxByRate.vat0?.amount]).toEqual([88500n, 0n]);
  });
  it("currencies without decimals and with three", () => {
    expect(computeLine(line(105n, 1000, one, "JPY")).tax.amount).toBe(11n); // 10.5
    expect(computeLine(line(1005n, 500, one, "KWD")).tax.amount).toBe(50n); // 50.25
  });
  it("a refund mirrors the invoice and net + tax == gross with several rates per line", () => {
    for (const inclusive of [false, true]) {
      const taxes = [rate(500, "a"), { ...rate(1500, "b"), compound: true }].map((t) => ({ ...t, inclusive }));
      const doc = (price: bigint) => {
        const l = { unitPrice: usd(price), quantity: { num: 3n, den: 2n }, taxes };
        return [l, l, { ...l, quantity: one }];
      };
      for (const mode of ["per_line", "per_document"] as const) {
        for (let price = 1n; price <= 100n; price++) {
          const d = computeDocument(doc(price), mode);
          expect(d.net.amount + d.tax.amount).toBe(d.gross.amount);
          expect((d.taxByRate.a?.amount ?? 0n) + (d.taxByRate.b?.amount ?? 0n)).toBe(d.tax.amount);
          const r = computeDocument(doc(-price), mode);
          expect(amounts(r)).toEqual(amounts(d).map((n) => -n));
          expect(r.taxByRate.a?.amount).toBe(-(d.taxByRate.a?.amount ?? 0n));
        }
      }
    }
  });
});
