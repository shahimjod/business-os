import { t } from "@orbit/core/i18n";
import { amountError, fromMinor, misplacedSeparator, toMinor } from "../crm/money";

/** The URL form of custom field filters: a list of "key:value", money as "CUR:minor units". */
export type TextFilterType = "date" | "number" | "money";

/** What a typed filter becomes; an undefined value removes it. */
export function textFilterValue(type: TextFilterType, typed: string, currency: string): { value: string | undefined } | { error: string } {
  const s = typed.trim();
  if (!s) return { value: undefined };
  if (type === "date") return { value: s };
  if (type === "number") {
    if (misplacedSeparator(s)) return { error: amountError(s) };
    const plain = s.replace(/[\s,]/g, "");
    // The form's limit; the length keeps the "key:value" entry within what the list query accepts.
    return /^-?\d+(\.\d+)?$/.test(plain) && Math.abs(Number(plain)) <= Number.MAX_SAFE_INTEGER && plain.length <= 60 ? { value: plain } : { error: t("errors.invalid") };
  }
  const r = currency ? toMinor(s.replace(/^-/, ""), currency) : { ok: false as const };
  return r.ok ? { value: `${currency}:${s.startsWith("-") ? -r.amount : r.amount}` } : { error: amountError(s) };
}

/** The input text (and currency) of a stored filter value. */
export function textFilterText(type: TextFilterType, value: string | undefined): { text: string; currency: string } {
  if (type !== "money") return { text: value ?? "", currency: "" };
  const m = /^([A-Z]{3}):(-?)(\d+)$/.exec(value ?? "");
  return m ? { text: m[2] + fromMinor(BigInt(m[3]!), m[1]!), currency: m[1]! } : { text: "", currency: "" };
}

/** `list` with the entries of `key` replaced by one value, or removed. */
export function withFilter(list: readonly string[], key: string, value: string | undefined): string[] | undefined {
  const next = list.filter((e) => !e.startsWith(`${key}:`));
  if (value !== undefined) next.push(`${key}:${value}`);
  return next.length ? next : undefined;
}
