import { t } from "@orbit/core/i18n";
import { formatAmount } from "@/components/money";

/** Finance amounts are signed (positive is debit, negative is credit). People see the side by name, never a sign. */
export const debit = (amount: bigint, currency: string): string | null => (amount > 0n ? formatAmount(amount, currency) : null);
export const credit = (amount: bigint, currency: string): string | null => (amount < 0n ? formatAmount(-amount, currency) : null);

export function withSide(amount: bigint, currency: string): string {
  if (amount === 0n) return formatAmount(amount, currency);
  return amount > 0n ? t("finance.debitAmount", { amount: debit(amount, currency)! }) : t("finance.creditAmount", { amount: credit(amount, currency)! });
}
