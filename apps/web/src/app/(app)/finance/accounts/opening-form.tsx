"use client";
import { useState, useTransition, type FormEvent } from "react";
import { t } from "@orbit/core/i18n";
import { Button, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@orbit/ui";
import { amountError, fromMinor, toMinor } from "@/components/money";
import type { AccountRow } from "./accounts-view";

/** As the service: 3900 is the other side of every opening balance, and receivables come from invoices. */
export const canOpen = (a: AccountRow) => !a.archivedAt && a.systemKey !== "opening_balance" && a.systemKey !== "receivable";

/** Bank and cash. TDS receivable takes payments too, but holds no money. */
export const holdsMoney = (a: AccountRow) => a.isPaymentAccount && !a.systemKey;

type Side = "normal" | "opposite";
const debitIsNormal = (a: AccountRow) => a.type === "asset" || a.type === "expense";

/** The signed amount of the ledger (positive is debit), or the error text for the amount field. */
export function signedAmount(a: AccountRow, text: string, side: Side, currency: string): { amount: bigint } | { error: string } {
  if (!text.trim()) return { error: t("errors.required") };
  const parsed = toMinor(text, currency);
  if (!parsed.ok) return { error: amountError(text) };
  return { amount: (side === "normal") === debitIsNormal(a) ? parsed.amount : -parsed.amount };
}

/** The same amount as a person types it. */
export function typedAmount(a: AccountRow, amount: bigint, currency: string): { text: string; side: Side } {
  return { text: fromMinor(amount < 0n ? -amount : amount, currency), side: amount > 0n === debitIsNormal(a) ? "normal" : "opposite" };
}

function sideLabels(a: AccountRow): Record<Side, string> {
  if (holdsMoney(a)) return { normal: t("finance.opening.inAccount"), opposite: t("finance.opening.overdrawn") };
  if (debitIsNormal(a)) return { normal: t("finance.opening.normalDebit"), opposite: t("finance.opening.oppositeCredit") };
  return { normal: t(a.type === "liability" ? "finance.opening.weOwe" : "finance.opening.normalCredit"), opposite: t("finance.opening.oppositeDebit") };
}

export type OpeningInput = { accountId: string; date: string; amount: bigint; expectedEntryId: string | null };

/** Key it by the opening entry: after a conflict the page reloads, and the form starts again from the new one. */
export function OpeningForm({ account, currency, today, onSubmit }: { account: AccountRow; currency: string; today: string; onSubmit: (input: OpeningInput, setErrors: (e: Record<string, string>) => void) => Promise<void> }) {
  const current = account.opening;
  const start = current ? typedAmount(account, current.amount, currency) : { text: "", side: "normal" as const };
  const [date, setDate] = useState(current?.date ?? today);
  const [text, setText] = useState(start.text);
  const [side, setSide] = useState<Side>(start.side);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startSaving] = useTransition();
  const labels = sideLabels(account);

  function submit(e: FormEvent) {
    e.preventDefault();
    const signed = signedAmount(account, text, side, currency);
    const required: Record<string, string> = date ? {} : { date: t("errors.required") };
    if ("error" in signed) return setErrors({ ...required, amount: signed.error });
    if (!date) return setErrors(required);
    setErrors({});
    startSaving(() => onSubmit({ accountId: account.id, date, amount: signed.amount, expectedEntryId: current?.entryId ?? null }, setErrors));
  }

  return (
    <form noValidate onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{t(current ? "finance.opening.change" : "finance.opening.set")}</DialogTitle>
        <DialogDescription>{t("finance.opening.body", { code: account.code, name: account.name })}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <FormField label={t("finance.opening.date")} hint={t("finance.opening.dateHint")} error={errors.date}>
          {(p) => <Input {...p} type="date" required max={today} className="tabular-nums" value={date} onChange={(e) => setDate(e.target.value)} />}
        </FormField>
        <FormField label={t("finance.opening.amount", { currency })} hint={current ? t("finance.opening.removeHint") : undefined} error={errors.amount}>
          {(p) => <Input {...p} inputMode="decimal" required className="tabular-nums" value={text} onChange={(e) => setText(e.target.value)} />}
        </FormField>
        <FormField label={t("finance.opening.side")}>
          {(p) => (
            <Select value={side} onValueChange={(v) => setSide(v as Side)}>
              <SelectTrigger {...p}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="normal">{labels.normal}</SelectItem>
                <SelectItem value="opposite">{labels.opposite}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </FormField>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}
