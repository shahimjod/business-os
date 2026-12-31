
import { t, type MessageKey } from "@orbit/core/i18n";
import { Badge } from "@orbit/ui";

export type InvoiceState =
  | "draft"
  | "open"
  | "partlyPaid"
  | "paid"
  | "overdue"
  | "credited";

type InvoiceStateInput = {
  status: "draft" | "issued";
  total: bigint;
  paid: bigint;
  credited: bigint;
  balanceDue: bigint;
  dueDate: string | null;
  today: string;
};

export function invoiceState(invoice: InvoiceStateInput): InvoiceState {
  if (invoice.status === "draft") return "draft";

  if (invoice.total > 0n && invoice.credited >= invoice.total) {
    return "credited";
  }

  if (invoice.balanceDue <= 0n) return "paid";

  if (invoice.dueDate !== null && invoice.today > invoice.dueDate) {
    return "overdue";
  }

  if (invoice.paid > 0n) return "partlyPaid";

  return "open";
}

/**
 * Checks the 15th-of-following-month issue deadline.
 * This rule applies only to Saudi books.
 */
export function issuedLate(supplyDate: string, issueDate: string): boolean {
  const year = Number(supplyDate.slice(0, 4));
  const month = Number(supplyDate.slice(5, 7));

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  const deadline =
    `${String(nextYear).padStart(4, "0")}-` +
    `${String(nextMonth).padStart(2, "0")}-15`;

  return issueDate > deadline;
}

const badgeConfig: Record<
  InvoiceState,
  {
    tone: "neutral" | "info" | "accent" | "success" | "danger";
    label: MessageKey;
  }
> = {
  draft: {
    tone: "neutral",
    label: "finance.document.status.draft",
  },
  open: {
    tone: "info",
    label: "finance.document.status.open",
  },
  partlyPaid: {
    tone: "accent",
    label: "finance.document.status.partlyPaid",
  },
  paid: {
    tone: "success",
    label: "finance.document.status.paid",
  },
  overdue: {
    tone: "danger",
    label: "finance.document.status.overdue",
  },
  credited: {
    tone: "neutral",
    label: "finance.document.status.credited",
  },
};

export function InvoiceStatusBadge({ state }: { state: InvoiceState }) {
  const config = badgeConfig[state];

  return <Badge tone={config.tone}>{t(config.label)}</Badge>;
}
