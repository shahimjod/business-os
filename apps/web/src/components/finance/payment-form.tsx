"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from "react";
import { t } from "@orbit/core/i18n";
import {
  Button,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orbit/ui";
import {
  formatAmount,
  fromMinor,
  toMinor,
} from "../money";
import {
  calculateStillOpen,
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

export function PaymentForm(props: PaymentFormProps): ReactElement {
  const formRef = useRef<HTMLFormElement>(null);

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

  // Focus the first invalid field after an unsuccessful save.
  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
    }
  }, [errors]);

  function clearError(field: keyof PaymentInput) {
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  // Amount and TDS share a combined balance limit.
  function clearAmountErrors() {
    setErrors((current) => {
      const next = { ...current };
      delete next.amount;
      delete next.withheld;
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

  const stillOpen =
    parsedAmount.ok && parsedWithheld.ok
      ? calculateStillOpen(
          props.balanceDue,
          parsedAmount.amount,
          parsedWithheld.amount,
        )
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
      ref={formRef}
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
              clearAmountErrors();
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
                clearAmountErrors();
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
          <Select
            value={accountId}
            onValueChange={(value) => {
              setAccountId(value);
              clearError("accountId");
            }}
          >
            <SelectTrigger {...p}>
              <SelectValue
                placeholder={t("finance.payment.accountPlaceholder")}
              />
            </SelectTrigger>
            <SelectContent>
              {props.accounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>

      <FormField label={t("finance.payment.method")}>
        {(p) => (
          <Select
            value={method}
            onValueChange={(value) => {
              setMethod(value as PaymentMethod);
            }}
          >
            <SelectTrigger {...p}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="bank_transfer">
                {t("finance.payment.method.bankTransfer")}
              </SelectItem>
              <SelectItem value="cash">
                {t("finance.payment.method.cash")}
              </SelectItem>
              <SelectItem value="card">
                {t("finance.payment.method.card")}
              </SelectItem>
              <SelectItem value="other">
                {t("finance.payment.method.other")}
              </SelectItem>
            </SelectContent>
          </Select>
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
          {t("common.cancel")}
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
