import { currencyExponent } from "./currencies";

export { currencyExponent, UnknownCurrencyError } from "./currencies";

export type Money = { amount: bigint; currency: string };
export type Ratio = { num: bigint; den: bigint };
export type Rounding = "half_even" | "half_up";

export class CurrencyMismatchError extends Error {
  constructor(a: string, b: string) {
    super(`Currency mismatch: ${a} vs ${b}`);
    this.name = "CurrencyMismatchError";
  }
}

const abs = (n: bigint): bigint => (n < 0n ? -n : n);
const pow10 = (e: number): bigint => 10n ** BigInt(e);

/** num/den rounded to an integer. Ties: half_up = away from zero, half_even = to even. Symmetric for negatives. */
export function roundDiv(num: bigint, den: bigint, mode: Rounding = "half_even"): bigint {
  if (den === 0n) throw new Error("Division by zero");
  const neg = num < 0n !== den < 0n;
  const a = abs(num);
  const d = abs(den);
  let q = a / d;
  const twice = 2n * (a % d);
  if (twice > d || (twice === d && (mode === "half_up" || q % 2n === 1n))) q += 1n;
  return neg ? -q : q;
}

export function parseMoney(input: string, currency: string): Money {
  const exp = currencyExponent(currency);
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(input.trim());
  if (!m) throw new Error(`Invalid money amount: "${input}"`);
  const frac = m[3] ?? "";
  if (frac.length > exp) throw new Error(`${currency} allows at most ${exp} decimal places: "${input}"`);
  const minor = BigInt(m[2] ?? "0") * pow10(exp) + BigInt(frac.padEnd(exp, "0") || "0");
  return { amount: m[1] ? -minor : minor, currency };
}

export function formatMoney(m: Money, locale = "en-US"): string {
  const exp = currencyExponent(m.currency);
  const a = abs(m.amount);
  const scale = pow10(exp);
  const digits = exp === 0 ? `${a}` : `${a / scale}.${String(a % scale).padStart(exp, "0")}`;
  // Decimal string keeps full precision (no Number round-trip).
  const value = `${m.amount < 0n ? "-" : ""}${digits}` as `${number}`;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: m.currency,
    minimumFractionDigits: exp,
    maximumFractionDigits: exp,
  }).format(value);
}

function sameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
}

export function addMoney(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return { amount: a.amount + b.amount, currency: a.currency };
}

export function multiplyMoney(m: Money, factor: Ratio, rounding: Rounding = "half_even"): Money {
  return { amount: roundDiv(m.amount * factor.num, factor.den, rounding), currency: m.currency };
}
