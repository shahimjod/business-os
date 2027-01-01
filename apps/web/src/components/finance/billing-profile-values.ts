
import { normalizeEmail } from "@orbit/core/contact";
import { t } from "@orbit/core/i18n";

export type BillingInput = {
  taxNumber: string;
  email: string;
  paymentTermsDays: string;
  street: string;
  buildingNo: string;
  district: string;
  city: string;
  postalCode: string;
  state: string;
  country: string;
};

export function billingErrors(
  input: BillingInput,
  checkTaxNumber: (taxNumber: string, state: string) => string | null,
): Partial<Record<keyof BillingInput, string>> {
  const values = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value.trim()]),
  ) as BillingInput;

  const errors: Partial<Record<keyof BillingInput, string>> = {};

  if (!values.street) errors.street = t("errors.required");
  if (!values.city) errors.city = t("errors.required");
  if (!values.country) errors.country = t("errors.required");

  if (values.country === "IN") {
    if (!values.state) errors.state = t("errors.required");

    if (!/^\d{6}$/.test(values.postalCode)) {
      errors.postalCode = t("finance.billing.pinInvalid");
    }

    if (values.taxNumber) {
      const taxError = checkTaxNumber(values.taxNumber, values.state);
      if (taxError) errors.taxNumber = taxError;
    }
  }

  if (values.paymentTermsDays) {
    if (!/^\d+$/.test(values.paymentTermsDays)) {
      errors.paymentTermsDays = t("finance.books.error.terms");
    } else {
      const days = Number(values.paymentTermsDays);
      if (days > 365) {
        errors.paymentTermsDays = t("finance.books.error.terms");
      }
    }
  }

  if (values.email && !normalizeEmail(values.email)) {
    errors.email = t("errors.email");
  }

  return errors;
}
