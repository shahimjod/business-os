import { currencyExponent } from "@orbit/core/money";
import { formatAmount } from "../money";

// Client-safe: types and pure helpers of the Home cards. Amounts are bigint minor units until they are text or a bar length.
export type Money = { currency: string; amount: bigint };
export type HomeMonth = { month: string; won: number; lost: number; wonTotals: Money[] };
export type HomeStage = { id: string; name: string; count: number; totals: Money[] };
export type HomeOwner = { id: string; name: string; count: number };
export type HomeDeals = { months: HomeMonth[]; stages: HomeStage[]; owners: HomeOwner[]; currencies: string[] };

const localeOf = (currency: string) => (currency === "INR" ? "en-IN" : "en-US"); // rupees group in lakh and crore

/** "₹12,45,000"; decimals only when there are any. */
export function homeMoney(amount: bigint, currency: string): string {
  const text = formatAmount(amount, currency, localeOf(currency));
  return amount % 10n ** BigInt(currencyExponent(currency)) === 0n ? text.replace(/\.0+(?!\d)/, "") : text;
}

/** Chart size of an amount in major units; for drawing only. */
export const toMajor = (minor: bigint | number, currency: string): number => Number(minor) / 10 ** currencyExponent(currency);

/** "₹4L", "$12.5K" for a chart axis; `minor` is an axis step, not a stored amount. */
export const shortMoney = (minor: number, currency: string): string =>
  new Intl.NumberFormat(localeOf(currency), { style: "currency", currency, notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(toMajor(minor, currency));

/** One total per currency, sorted by code. */
export function sumTotals(lists: Money[][]): Money[] {
  const by = new Map<string, bigint>();
  for (const m of lists.flat()) by.set(m.currency, (by.get(m.currency) ?? 0n) + m.amount);
  return [...by].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => (a.currency < b.currency ? -1 : 1));
}

export const totalIn = (totals: Money[], currency: string): bigint => totals.find((m) => m.currency === currency)?.amount ?? 0n;

/** The totals in the other currencies as text, "" when there are none. */
export const otherTotals = (totals: Money[], currency: string): string =>
  totals
    .filter((m) => m.currency !== currency && m.amount !== 0n)
    .map((m) => homeMoney(m.amount, m.currency))
    .join(" · ");

/** The currencies in use, the base currency first; only the base currency when there are no amounts. */
export function currenciesOf(base: string, lists: Money[][]): string[] {
  const used = sumTotals(lists).map((m) => m.currency);
  if (!used.length) return [base];
  return used.includes(base) ? [base, ...used.filter((c) => c !== base)] : used;
}

/** Whole percent against the previous month; null when that one was zero. */
export const growth = (now: bigint, before: bigint): number | null => (before === 0n ? null : Math.round((Number(now - before) / Number(before)) * 100));

export const runningTotals = (values: bigint[]): bigint[] => values.map((_, i) => values.slice(0, i + 1).reduce((a, b) => a + b, 0n));

export const averageOf = (values: bigint[]): bigint => (values.length ? values.reduce((a, b) => a + b, 0n) / BigInt(values.length) : 0n);

export const CHART_IDS = ["won", "stages", "wonLost", "owners"] as const;
export type ChartId = (typeof CHART_IDS)[number];
export const VIEWS = {
  won: ["area", "bars", "line", "sum", "table"],
  stages: ["ring", "bars", "funnel", "table"],
  wonLost: ["side", "stack", "line", "table"],
  owners: ["bars", "ring", "table"],
} as const satisfies Record<ChartId, readonly string[]>;

/** What this person last picked in the View menus. Kept in the browser; holds no business data. */
export type Choices = { [K in ChartId]: (typeof VIEWS)[K][number] } & { shown: ChartId[]; average: boolean; amounts: boolean; measure: "count" | "value" };
export const DEFAULT_CHOICES: Choices = { won: "area", stages: "ring", wonLost: "side", owners: "bars", shown: ["won", "stages", "wonLost"], average: false, amounts: false, measure: "count" };

/** Stored text is untrusted (an older version, edited by hand): every unknown part falls back to its default. */
export function parseChoices(raw: string | null): Choices {
  let v: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "");
    if (parsed && typeof parsed === "object") v = parsed as Record<string, unknown>;
  } catch {
    // keep the defaults
  }
  const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T => options.find((o) => o === value) ?? fallback;
  const d = DEFAULT_CHOICES;
  return {
    won: pick(v.won, VIEWS.won, d.won),
    stages: pick(v.stages, VIEWS.stages, d.stages),
    wonLost: pick(v.wonLost, VIEWS.wonLost, d.wonLost),
    owners: pick(v.owners, VIEWS.owners, d.owners),
    shown: Array.isArray(v.shown) ? CHART_IDS.filter((id) => (v.shown as unknown[]).includes(id)) : d.shown,
    average: v.average === true,
    amounts: v.amounts === true,
    measure: pick(v.measure, ["count", "value"], d.measure),
  };
}
