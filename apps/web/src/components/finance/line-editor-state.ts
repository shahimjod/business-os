import { t } from "@orbit/core/i18n";
import { amountError, toMinor } from "../crm/money";

export type DraftLine = {
  key: string; description: string; itemCode: string; unit: string;
  quantity: string; unitPrice: string; accountId: string; taxRateId: string | null;
};

export function emptyLine(key: string, defaults: { accountId: string; taxRateId: string | null }): DraftLine {
  return {
    key, description: "", itemCode: "", unit: "", quantity: "1", unitPrice: "",
    accountId: defaults.accountId, taxRateId: defaults.taxRateId,
  };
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

export function lineErrors(line: DraftLine, currency: string): Partial<Record<keyof DraftLine, string>> {
  const errors: Partial<Record<keyof DraftLine, string>> = {};
  const invalid = t("errors.invalid");

  if (!line.description.trim()) errors.description = invalid;
  if (!/^\d+(\.\d{1,6})?$/.test(line.quantity) || !/[1-9]/.test(line.quantity)) errors.quantity = invalid;
  if (!toMinor(line.unitPrice, currency).ok) errors.unitPrice = amountError(line.unitPrice);
  if (line.itemCode && !/^[A-Z0-9]{2,20}$/.test(line.itemCode)) errors.itemCode = invalid;
  if (line.unit.length > 8) errors.unit = invalid;

  return errors;
}
export function addLine(lines: DraftLine[], key: string, defaults: { accountId: string; taxRateId: string | null }): DraftLine[] {
  return [...lines, emptyLine(key, defaults)];
}