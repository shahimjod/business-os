import { t, type MessageKey } from "@orbit/core/i18n";
import { Badge } from "@orbit/ui";

export type QuoteState =
  | "draft"
  | "sent"
  | "expired"
  | "accepted"
  | "declined"
  | "invoiced";

export function quoteState(q: {
  status: "draft" | "sent" | "accepted" | "declined";
  validUntil: string | null;
  hasInvoice: boolean;
  today: string;
}): QuoteState {
  if (q.status === "accepted" && q.hasInvoice) {
    return "invoiced";
  }

  if (
    q.status === "sent" &&
    q.validUntil !== null &&
    q.today > q.validUntil
  ) {
    return "expired";
  }

  return q.status;
}

const quoteStatusConfig: Record<
  QuoteState,
  {
    tone: "neutral" | "info" | "danger" | "accent" | "success";
    label: MessageKey;
  }
> = {
  draft: {
    tone: "neutral",
    label: "finance.quote.status.draft",
  },
  sent: {
    tone: "info",
    label: "finance.quote.status.sent",
  },
  expired: {
    tone: "danger",
    label: "finance.quote.status.expired",
  },
  accepted: {
    tone: "accent",
    label: "finance.quote.status.accepted",
  },
  declined: {
    tone: "neutral",
    label: "finance.quote.status.declined",
  },
  invoiced: {
    tone: "success",
    label: "finance.quote.status.invoiced",
  },
};

export function QuoteStatusBadge({ state }: { state: QuoteState }) {
  const config = quoteStatusConfig[state];

  return <Badge tone={config.tone}>{t(config.label)}</Badge>;
}