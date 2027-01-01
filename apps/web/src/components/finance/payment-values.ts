import { t } from "@orbit/core/i18n";
import { amountError, toMinor } from "../money";

export type PaymentMethod =
  | "bank_transfer"
  | "cash"
  | "card"
  | "other";

export type PaymentInput = {
  date: string;
  amount: string;
  withheld: string;
  accountId: string;
  method: PaymentMethod;
  reference: string;
};

export type PaymentValues = {
  date: string;
  amount: bigint;
  withheld: bigint;
  accountId: string;
  method: PaymentMethod;
  reference: string | null;
};

type PaymentRules = {
  balanceDue: bigint;
  currency: string;
  today: string;
  allowWithheld: boolean;
};

type PaymentResult =
  | { ok: true; values: PaymentValues }
  | {
      ok: false;
      errors: Partial<Record<keyof PaymentInput, string>>;
    };

// Calculate the outstanding balance after received amount and TDS.
export function calculateStillOpen(
  balanceDue: bigint,
  amount: bigint,
  withheld: bigint,
): bigint | null {
  const combined = amount + withheld;

  return combined <= balanceDue
    ? balanceDue - combined
    : null;
}

export function readPayment(
  input: PaymentInput,
  rules: PaymentRules,
): PaymentResult {
  const errors: Partial<Record<keyof PaymentInput, string>> = {};

  const date = input.date.trim();
  const accountId = input.accountId.trim();
  const reference = input.reference.trim();

  // Validate the payment date.
  if (!date) {
    errors.date = t("errors.required");
  } else if (date > rules.today) {
    errors.date = t("errors.invalid");
  }

  // An empty received amount means zero.
  let amount = 0n;
  let amountValid = true;

  if (input.amount.trim() !== "") {
    const parsed = toMinor(input.amount, rules.currency);

    if (parsed.ok) {
      amount = parsed.amount;
    } else {
      amountValid = false;
      errors.amount = amountError(input.amount);
    }
  }

  // An empty TDS amount also means zero.
  let withheld = 0n;
  let withheldValid = true;

  if (input.withheld.trim() !== "") {
    const parsed = toMinor(input.withheld, rules.currency);

    if (parsed.ok) {
      withheld = parsed.amount;
    } else {
      withheldValid = false;
      errors.withheld = amountError(input.withheld);
    }
  }

  // TDS must be enabled for this payment.
  if (withheldValid && withheld > 0n && !rules.allowWithheld) {
    errors.withheld = t("errors.forbidden");
  }

  // An account is required only when money is actually received.
  if (amountValid && amount > 0n && !accountId) {
    errors.accountId = t("errors.required");
  }

  // Validate the combined received amount and TDS.
  if (amountValid && withheldValid) {
    const total = amount + withheld;

    if (total === 0n) {
      errors.amount = t("errors.invalid");
    } else if (total > rules.balanceDue) {
      const message = t("finance.payment.balanceExceeded");
      errors.amount = message;
      errors.withheld = message;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    values: {
      date,
      amount,
      withheld,
      accountId,
      method: input.method,
      reference: reference || null,
    },
  };
}
