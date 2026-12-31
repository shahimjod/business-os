"use client";

import { t } from "@orbit/core/i18n";
import { Button, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@orbit/ui";
import { useEffect, useRef } from "react";
import { formatAmount } from "../crm/money";
import { addLine, focusTarget, lineErrors, moveLine, removeLine, updateLine, type DraftLine } from "./line-editor-state";

const NO_TAX = "none";
let keyCount = 0;

type Props = {
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  currency: string;
  taxRates: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
  amounts: Record<string, bigint | null>;
  totals: { net: bigint; taxes: { label: string; amount: bigint }[]; total: bigint } | null;
  disabled?: boolean;
  showErrors?: boolean;
  bilingual?: boolean;
};

const TEXT_FIELDS = [
  { name: "description", label: "finance.lines.description", span: "md:col-span-3" },
  { name: "descriptionAr", label: "finance.lines.descriptionAr", span: "md:col-span-3" },
  { name: "itemCode", label: "finance.lines.itemCode", span: "" },
  { name: "unit", label: "finance.lines.unit", span: "" },
  { name: "quantity", label: "finance.lines.quantity", span: "" },
  { name: "unitPrice", label: "finance.lines.unitPrice", span: "" },
] as const;

export function LineEditor({
  lines, onChange, currency, taxRates, accounts, amounts, totals,
  disabled = false, showErrors = false, bilingual = false,
}: Props): React.ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);

  useEffect(() => {
    if (!pending.current) return;
    root.current?.querySelector<HTMLButtonElement>(`[data-focus="${pending.current}"]`)?.focus();
    pending.current = null;
  }, [lines]);

  const money = (amount: bigint | null | undefined) => (amount == null ? "–" : formatAmount(amount, currency));
  const change = (key: string, value: Partial<Omit<DraftLine, "key">>) => onChange(updateLine(lines, key, value));
  const fields = TEXT_FIELDS.filter((f) => bilingual || f.name !== "descriptionAr");

  return (
    <div ref={root} className="flex flex-col gap-3">
      {lines.map((line, i) => {
        const n = i + 1;
        const errors = showErrors ? lineErrors(line, currency, bilingual) : {};
        return (
          <fieldset key={line.key} className="min-w-0 rounded-(--radius-md) border border-border p-3">
            <legend className="px-1 text-sm font-medium text-text">{t("finance.lines.line", { n })}</legend>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {fields.map((f) => (
                <FormField key={f.name} label={t(f.label)} error={errors[f.name]} className={f.span}>
                  {(control) => (
                    <Input
                      {...control}
                      value={line[f.name]}
                      disabled={disabled}
                      lang={f.name === "descriptionAr" ? "ar" : undefined}
                      dir={f.name === "descriptionAr" ? "rtl" : undefined}
                      inputMode={f.name === "quantity" || f.name === "unitPrice" ? "decimal" : "text"}
                      onChange={(e) => change(line.key, { [f.name]: e.target.value })}
                    />
                  )}
                </FormField>
              ))}
              <FormField label={t("finance.lines.account")} error={errors.accountId}>
                {(control) => (
                  <Select value={line.accountId} disabled={disabled} onValueChange={(accountId) => change(line.key, { accountId })}>
                    <SelectTrigger {...control}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField label={t("finance.lines.taxRate")}>
                {(control) => (
                  <Select
                    value={line.taxRateId ?? NO_TAX}
                    disabled={disabled}
                    onValueChange={(v) => change(line.key, { taxRateId: v === NO_TAX ? null : v })}
                  >
                    <SelectTrigger {...control}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_TAX}>{t("finance.lines.noTax")}</SelectItem>
                      {taxRates.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-text">
                {t("finance.lines.amount")}: <span className="tabular-nums">{money(amounts[line.key])}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" size="sm" data-focus={`up:${line.key}`}
                  disabled={disabled || i === 0} aria-label={t("finance.lines.moveUpLine", { n })}
                  onClick={() => { pending.current = focusTarget(lines, line.key, "up"); onChange(moveLine(lines, line.key, -1)); }}>
                  {t("finance.lines.moveUp")}
                </Button>
                <Button type="button" variant="secondary" size="sm" data-focus={`down:${line.key}`}
                  disabled={disabled || i === lines.length - 1} aria-label={t("finance.lines.moveDownLine", { n })}
                  onClick={() => { pending.current = focusTarget(lines, line.key, "down"); onChange(moveLine(lines, line.key, 1)); }}>
                  {t("finance.lines.moveDown")}
                </Button>
                <Button type="button" variant="ghost" size="sm" data-focus={`remove:${line.key}`}
                  disabled={disabled || lines.length === 1} aria-label={t("finance.lines.removeLine", { n })}
                  onClick={() => { pending.current = focusTarget(lines, line.key, "remove"); onChange(removeLine(lines, line.key)); }}>
                  {t("finance.lines.remove")}
                </Button>
              </div>
            </div>
          </fieldset>
        );
      })}

      <Button type="button" variant="secondary" className="self-start" data-focus="add" disabled={disabled}
        onClick={() => onChange(addLine(lines, `new-${++keyCount}`, { accountId: accounts[0]?.id ?? "", taxRateId: null }))}>
        {t("finance.lines.add")}
      </Button>

      <dl className="ml-auto grid grid-cols-2 gap-x-6 gap-y-1 text-right text-sm text-text tabular-nums">
        <dt>{t("finance.lines.net")}</dt><dd>{money(totals?.net)}</dd>
        {totals?.taxes.map((tax, i) => (
          <div key={i} className="contents"><dt>{tax.label}</dt><dd>{money(tax.amount)}</dd></div>
        ))}
        <dt className="font-medium">{t("finance.lines.total")}</dt><dd className="font-medium">{money(totals?.total)}</dd>
      </dl>
    </div>
  );
}