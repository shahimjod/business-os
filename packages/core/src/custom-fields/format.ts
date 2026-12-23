import type { FieldDefinitionLike } from "./types";
import { currencyExponent } from "../money/currencies";

type FormatOptions = {
  locale?: string;
  timeZone?: string;
};

const EMPTY_VALUE = "—";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatMoneyValue(
  value: unknown,
  locale: string,
): string {
  if (!isRecord(value)) return EMPTY_VALUE;

  const { amount, currency } = value;

  if (
    typeof amount !== "string" ||
    !/^-?\d+$/.test(amount) ||
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    return EMPTY_VALUE;
  }

  try {
    const exponent = currencyExponent(currency);
    const negative = amount.startsWith("-");
    const digits = negative ? amount.slice(1) : amount;
    // Never format an amount of zero as negative: "-0" and "-000" both show "$0.00".
    const isZero = /^0+$/.test(digits);
    const padded = digits.padStart(exponent + 1, "0");

    // Amount is stored in minor units (for USD, cents).
    const major =
      exponent === 0
        ? digits
        : `${padded.slice(0, -exponent)}.${padded.slice(-exponent)}`;

    // Shortcut: precision may be lost above 2^53 minor units; use BigInt if needed.
    const numericValue = Number(`${negative && !isZero ? "-" : ""}${major}`);

    if (!Number.isFinite(numericValue)) return EMPTY_VALUE;

    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    }).format(numericValue);
  } catch {
    return EMPTY_VALUE;
  }
}

export function formatCustomFieldValue(
  def: FieldDefinitionLike,
  value: unknown,
  opts: FormatOptions = {},
): string {
  if (value === null || value === undefined || value === "") {
    return EMPTY_VALUE;
  }

  const locale = opts.locale ?? "en-GB";

  try {
    switch (def.type) {
      case "text":
      case "long_text":
      case "email":
      case "url":
      case "phone":
        return typeof value === "string" ? value : EMPTY_VALUE;

      case "number":
        return typeof value === "number" && Number.isFinite(value)
          ? new Intl.NumberFormat(locale).format(value)
          : EMPTY_VALUE;

      case "money":
        return formatMoneyValue(value, locale);

      case "date": {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return EMPTY_VALUE;
        }

        const date = new Date(`${value}T00:00:00.000Z`);

        if (
          Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== value
        ) {
          return EMPTY_VALUE;
        }

        return new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(date);
      }

      case "datetime": {
        if (typeof value !== "string") return EMPTY_VALUE;

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return EMPTY_VALUE;

        return new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: opts.timeZone ?? "UTC",
        }).format(date);
      }

      case "boolean":
        return typeof value === "boolean" ? (value ? "Yes" : "No") : EMPTY_VALUE;

      case "select": {
        if (typeof value !== "string") return EMPTY_VALUE;

        return (
          def.options?.options?.find((option) => option.value === value)?.label ??
          value
        );
      }

      case "multi_select": {
        if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
          return EMPTY_VALUE;
        }

        if (value.length === 0) return EMPTY_VALUE;

        const options = def.options?.options ?? [];

        return value
          .map((item) => options.find((option) => option.value === item)?.label ?? item)
          .join(", ");
      }

      default:
        return EMPTY_VALUE;
    }
  } catch {
    return EMPTY_VALUE;
  }
}
