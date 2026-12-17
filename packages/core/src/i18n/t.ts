import { en, type MessageKey } from "./en";

const plural = new Intl.PluralRules("en");

/** Looks up `key` in the English catalog and fills `{var}` placeholders; plural entries select on `vars.count`. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const entry: string | { one: string; other: string } = en[key];
  const text =
    typeof entry === "string" ? entry : plural.select(Number(vars?.count ?? 0)) === "one" ? entry.one : entry.other;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (vars && name in vars ? String(vars[name]) : m));
}

export { en, type MessageKey };
