import { CurrencyMismatchError, roundDiv, type Money, type Ratio } from "../money/money";

export type TaxRate = { id: string; rateBps: number; inclusive: boolean; compound: boolean };
export type Totals = { net: Money; tax: Money; gross: Money; taxByRate: Record<string, Money> };
export type LineInput = { unitPrice: Money; quantity: Ratio; taxes: TaxRate[] };
export type RoundingMode = "per_line" | "per_document";

// Exact rational arithmetic; all values are minor units until rounded.
type Q = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const q = (n: bigint, d = 1n): Q => {
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
};
const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
const div = (a: Q, b: Q): Q => q(a.n * b.d, a.d * b.n);
const ZERO = q(0n);
const round = (x: Q): bigint => roundDiv(x.n, x.d, "half_up"); // ties away from zero, so a refund mirrors its invoice

type Exact = { inclusive: boolean; net: Q; gross: Q; tax: Record<string, Q> };

function exactLine(l: LineInput): Exact {
  if (l.quantity.den === 0n) throw new Error("Quantity denominator must not be zero");
  if (l.taxes.length > 0 && l.taxes.some((t) => t.inclusive !== l.taxes[0]?.inclusive)) {
    throw new Error("Cannot mix inclusive and exclusive taxes on one line");
  }
  const inclusive = l.taxes[0]?.inclusive ?? false;
  const base = q(l.unitPrice.amount * l.quantity.num, l.quantity.den); // price x qty (net if exclusive, gross if inclusive)
  // Each tax = coefficient x net. Compound taxes apply to net + preceding non-compound taxes.
  let nonCompoundSum = ZERO;
  const coef = l.taxes.map((t) => {
    const r = q(BigInt(t.rateBps), 10000n);
    const c = t.compound ? mul(r, add(q(1n), nonCompoundSum)) : r;
    if (!t.compound) nonCompoundSum = add(nonCompoundSum, c);
    return c;
  });
  const totalCoef = coef.reduce(add, ZERO);
  // Without included tax the line amount is rounded first and tax is calculated from that amount (D7).
  const net = inclusive ? div(base, add(q(1n), totalCoef)) : q(round(base));
  const tax: Record<string, Q> = {};
  l.taxes.forEach((t, i) => {
    const c = coef[i] ?? ZERO;
    tax[t.id] = add(tax[t.id] ?? ZERO, mul(net, c));
  });
  return { inclusive, net, gross: inclusive ? base : add(net, mul(net, totalCoef)), tax };
}

function roundGroup(parts: Exact[], currency: string): Totals {
  const sum = (f: (e: Exact) => Q) => parts.reduce((s, e) => add(s, f(e)), ZERO);
  const inclusive = parts[0]?.inclusive ?? false;
  const taxByRate: Record<string, Money> = {};
  let tax = 0n;
  for (const id of new Set(parts.flatMap((e) => Object.keys(e.tax)))) {
    const amount = round(sum((e) => e.tax[id] ?? ZERO));
    taxByRate[id] = { amount, currency };
    tax += amount;
  }
  // Anchor on the figure the user typed (net if exclusive, gross if inclusive) so net + tax == gross exactly.
  const net = inclusive ? 0n : round(sum((e) => e.net));
  const gross = inclusive ? round(sum((e) => e.gross)) : net + tax;
  return {
    net: { amount: inclusive ? gross - tax : net, currency },
    tax: { amount: tax, currency },
    gross: { amount: gross, currency },
    taxByRate,
  };
}

export function computeLine(input: LineInput): Totals {
  return roundGroup([exactLine(input)], input.unitPrice.currency);
}

function sumTotals(list: Totals[], currency: string): Totals {
  const zero = (): Money => ({ amount: 0n, currency });
  const out: Totals = { net: zero(), tax: zero(), gross: zero(), taxByRate: {} };
  for (const t of list) {
    out.net.amount += t.net.amount;
    out.tax.amount += t.tax.amount;
    out.gross.amount += t.gross.amount;
    for (const [id, m] of Object.entries(t.taxByRate)) {
      out.taxByRate[id] = { amount: (out.taxByRate[id]?.amount ?? 0n) + m.amount, currency };
    }
  }
  return out;
}

export function computeDocument(lines: LineInput[], mode: RoundingMode): Totals {
  const first = lines[0];
  if (!first) throw new Error("Cannot compute a document with no lines");
  const currency = first.unitPrice.currency;
  for (const l of lines) {
    if (l.unitPrice.currency !== currency) throw new CurrencyMismatchError(currency, l.unitPrice.currency);
  }
  if (mode === "per_line") return sumTotals(lines.map(computeLine), currency);
  // per_document: tax is rounded once per tax id over the whole document. Inclusive and exclusive lines are anchored separately.
  const exact = lines.map(exactLine);
  return sumTotals(
    [exact.filter((e) => !e.inclusive), exact.filter((e) => e.inclusive)].filter((g) => g.length > 0).map((g) => roundGroup(g, currency)),
    currency,
  );
}
