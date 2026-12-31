import { t } from "@orbit/core/i18n";
import { amountError, toMinor } from "../crm/money";

export type DraftLine = {
  key: string; description: string; descriptionAr: string; itemCode: string; unit: string;
  quantity: string; unitPrice: string; accountId: string; taxRateId: string | null;
};

export function emptyLine(key: string, defaults: { accountId: string; taxRateId: string | null }): DraftLine {
  return {
    key, description: "", descriptionAr: "", itemCode: "", unit: "", quantity: "1", unitPrice: "",
    accountId: defaults.accountId, taxRateId: defaults.taxRateId,
  };
}

export function addLine(lines: DraftLine[], key: string, defaults: { accountId: string; taxRateId: string | null }): DraftLine[] {
  return [...lines, emptyLine(key, defaults)];
}

export function updateLine(lines: DraftLine[], key: string, change: Partial<Omit<DraftLine, "key">>): DraftLine[] {
  return lines.map((l) => (l.key === key ? { ...l, ...change } : l));
}

export function removeLine(lines: DraftLine[], key: string): DraftLine[] {
  return lines.length <= 1 ? lines : lines.filter((l) => l.key !== key);
}

export function moveLine(lines: DraftLine[], key: string, by: -1 | 1): DraftLine[] {
  const from = lines.findIndex((l) => l.key === key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= lines.length) return lines;
  const next = [...lines];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** The button to focus after an action, worked out from the lines before it. */
export function focusTarget(lines: DraftLine[], key: string, action: "remove" | "up" | "down"): string {
  const i = lines.findIndex((l) => l.key === key);
  if (action === "remove") {
    const next = lines[i + 1] ?? lines[i - 1];
    // With one line left its Remove is disabled, so go to "Add line".
    return lines.length > 2 && next ? `remove:${next.key}` : "add";
  }
  if (action === "up") return i <= 1 ? `down:${key}` : `up:${key}`;
  return i >= lines.length - 2 ? `up:${key}` : `down:${key}`;
}

export function lineErrors(line: DraftLine, currency: string, bilingual = false): Partial<Record<keyof DraftLine, string>> {
  const errors: Partial<Record<keyof DraftLine, string>> = {};
  const invalid = t("errors.invalid");
  const required = t("errors.required");

  if (!line.description.trim()) errors.description = required;
  if (bilingual && !line.descriptionAr.trim()) errors.descriptionAr = required;
  if (!line.quantity) errors.quantity = required;
  else if (!/^\d{1,12}(\.\d{1,6})?$/.test(line.quantity) || !/[1-9]/.test(line.quantity)) errors.quantity = invalid;
  if (!line.unitPrice) errors.unitPrice = required;
  else if (!toMinor(line.unitPrice, currency).ok) errors.unitPrice = amountError(line.unitPrice);
  if (line.itemCode && !/^[A-Z0-9]{2,20}$/.test(line.itemCode)) errors.itemCode = invalid;
  if (line.unit.length > 8) errors.unit = invalid;

  return errors;
}