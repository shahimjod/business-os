"use client";

import { useState, type FormEvent, type ReactElement } from "react";
import { t } from "@orbit/core/i18n";
import {
  Button,
  FormField,
  Input,
  cn,
  focusRing,
} from "@orbit/ui";
import {
  formatAmount,
  fromMinor,
  toMinor,
} from "@/components/crm/money";
import {
  readPayment,
  type PaymentInput,
  type PaymentMethod,
  type PaymentValues,
} from "./payment-values";

export type PaymentFormProps = {
  balanceDue: bigint;
  currency: string;
  today: string;
  allowWithheld: boolean;
  accounts: { id: string; name: string }[];
  pending: boolean;
  onSubmit: (values: PaymentValues) => void;
  onCancel: () => void;
};

const selectClass = cn(
  "orbit-transition h-8 w-full rounded-(--radius-sm) border border-border-strong",
  "bg-surface-1 px-3 text-sm text-text disabled:opacity-50",
  "aria-[invalid=true]:border-danger",
  focusRing,
);

export function PaymentForm(props: PaymentFormProps): ReactElement {
  const [date, setDate] = useState(props.today);
  const [amount, setAmount] = useState(
    fromMinor(props.balanceDue, props.currency),
  );
  const [withheld, setWithheld] = useState("");
  const [accountId, setAccountId] = useState(
    props.accounts[0]?.id ?? "",
  );
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<
    Partial<Record<keyof PaymentInput, string>>
  >({});

  function clearError(field: keyof PaymentInput) {
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  const parsedAmount = amount.trim()
    ? toMinor(amount, props.currency)
    : { ok: true as const, amount: 0n };

  const parsedWithheld =
    props.allowWithheld && withheld.trim()
      ? toMinor(withheld, props.currency)
      : { ok: true as const, amount: 0n };

  const combined =
    parsedAmount.ok && parsedWithheld.ok
      ? parsedAmount.amount + parsedWithheld.amount
      : null;

  const stillOpen =
    combined !== null && combined <= props.balanceDue
      ? props.balanceDue - combined
      : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (props.pending) return;

    const result = readPayment(
      {
        date,
        amount,
        withheld: props.allowWithheld ? withheld : "",
        accountId,
        method,
        reference,
      },
      {
        balanceDue: props.balanceDue,
        currency: props.currency,
        today: props.today,
        allowWithheld: props.allowWithheld,
      },
    );

    if (!result.ok) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    props.onSubmit(result.values);
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex w-full flex-col gap-4"
    >
      <h2 className="text-lg font-semibold">
        {t("finance.payment.submit")}
      </h2>

      <FormField
        label={t("finance.payment.date")}
        error={errors.date}
      >
        {(p) => (
          <Input
            {...p}
            type="date"
            required
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              clearError("date");
            }}
          />
        )}
      </FormField>

      <FormField
        label={t("finance.payment.amount")}
        error={errors.amount}
      >
        {(p) => (
          <Input
            {...p}
            inputMode="decimal"
            className="tabular-nums"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              clearError("amount");
            }}
          />
        )}
      </FormField>

      {props.allowWithheld && (
        <FormField
          label={t("finance.payment.withheld")}
          hint={t("finance.payment.withheldHint")}
          error={errors.withheld}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              className="tabular-nums"
              value={withheld}
              onChange={(event) => {
                setWithheld(event.target.value);
                clearError("withheld");
              }}
            />
          )}
        </FormField>
      )}

      <FormField
        label={t("finance.payment.account")}
        error={errors.accountId}
      >
        {(p) => (
          <select
            {...p}
            className={selectClass}
            value={accountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              clearError("accountId");
            }}
          >
            {props.accounts.length === 0 && (
              <option value="">
                {t("finance.payment.accountPlaceholder")}
              </option>
            )}

            {props.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField label={t("finance.payment.method")}>
        {(p) => (
          <select
            {...p}
            className={selectClass}
            value={method}
            onChange={(event) => {
              setMethod(event.target.value as PaymentMethod);
            }}
          >
            <option value="bank_transfer">
              {t("finance.payment.method.bankTransfer")}
            </option>

            <option value="cash">
              {t("finance.payment.method.cash")}
            </option>

            <option value="card">
              {t("finance.payment.method.card")}
            </option>

            <option value="other">
              {t("finance.payment.method.other")}
            </option>
          </select>
        )}
      </FormField>

      <FormField label={t("finance.payment.reference")}>
        {(p) => (
          <Input
            {...p}
            value={reference}
            onChange={(event) => {
              setReference(event.target.value);
              clearError("reference");
            }}
          />
        )}
      </FormField>

      <p
        role="status"
        aria-live="polite"
        className="text-sm font-medium text-text-muted"
      >
        {t("finance.payment.stillOpen", {
          amount:
            stillOpen === null
              ? "—"
              : formatAmount(stillOpen, props.currency),
        })}
      </p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          className="w-full sm:w-auto"
          onClick={props.onCancel}
        >
          {t("finance.payment.cancel")}
        </Button>

        <Button
          type="submit"
          className="w-full sm:w-auto"
          disabled={props.pending}
        >
          {t("finance.payment.submit")}
        </Button>
      </div>
    </form>
  );
}