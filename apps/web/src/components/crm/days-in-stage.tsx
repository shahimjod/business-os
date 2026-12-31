import { t } from "@orbit/core/i18n";
import { Badge } from "@orbit/ui";

const DAY_MS = 86_400_000;

function toUtcMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** Whole calendar days between two ISO date strings, using UTC. */
export function daysInStage(since: string, today: string): number {
  const difference = Math.floor((toUtcMs(today) - toUtcMs(since)) / DAY_MS);
  return Math.max(0, difference);
}

type DaysInStageProps = {
  since: string;
  today: string;
  status: "open" | "won" | "lost";
  stuckAfter?: number;
};

export function DaysInStage({
  since,
  today,
  status,
  stuckAfter,
}: DaysInStageProps) {
  if (status !== "open") {
    return null;
  }

  const count = daysInStage(since, today);

  if (count === 0) {
    return <Badge tone="neutral">{t("crm.deal.daysInStageToday")}</Badge>;
  }

  const isStuck = stuckAfter !== undefined && count > stuckAfter;

  return (
    <Badge tone={isStuck ? "warning" : "neutral"}>
      {isStuck
        ? t("crm.deal.stuck", { count })
        : t("crm.deal.daysInStage", { count })}
    </Badge>
  );
}