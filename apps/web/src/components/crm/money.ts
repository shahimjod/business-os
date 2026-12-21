import { currencyExponent, formatMoney, parseMoney } from "@orbit/core/money";

const MAX = 999_999_999_999_999n; // 10^15 - 1 minor units, as the deals amount check

/** Typed amount (major units) to minor units. Spaces and thousands commas are stripped; sign, exponent and extra decimals are rejected. */
export function toMinor(input: string, currency: string): { ok: true; amount: bigint } | { ok: false } {
  const s = input.replace(/[\s,]/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false };
  try {
    const { amount } = parseMoney(s, currency);
    return amount <= MAX ? { ok: true, amount } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export const formatAmount = (amount: bigint, currency: string, locale?: string): string => formatMoney({ amount, currency }, locale);

export const formatTotals = (totals: { currency: string; amount: bigint }[], locale?: string): string =>
  totals.map((m) => formatAmount(m.amount, m.currency, locale)).join(" · ");

/** Minor units as an editable major-units string ("12500.50"; "100" for JPY): the inverse of toMinor. */
export function fromMinor(amount: bigint, currency: string): string {
  const exp = currencyExponent(currency);
  if (exp === 0) return amount.toString();
  const s = amount.toString().padStart(exp + 1, "0");
  return `${s.slice(0, -exp)}.${s.slice(-exp)}`;
}
