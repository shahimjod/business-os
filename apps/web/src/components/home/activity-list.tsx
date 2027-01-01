import { initials } from "@orbit/core/contact";
import { t } from "@orbit/core/i18n";
import type { AuditFeedItem } from "@orbit/core";
import { Avatar, AvatarFallback, EmptyState } from "@orbit/ui";
import { describeHomeActivity } from "@/components/module/record-activity";
import { relativeTime } from "@/components/module/relative-time";

const exact = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** Who did what and when, on Home and on the activity page. */
export function ActivityList({ items, mine, now }: { items: AuditFeedItem[]; mine: boolean; now: Date }) {
  if (!items.length) {
    return (
      <div className="border-t border-border">
        <EmptyState title={t("home.activity.empty")} description={t(mine ? "home.activity.emptyMine" : "home.activity.emptyBody")} />
      </div>
    );
  }
  return (
    <ol>
      {items.map((a, i) => {
        const actor = a.actorName ?? t("activity.someone");
        return (
          <li key={a.id} style={{ "--i": Math.min(i, 8) } as React.CSSProperties} className="orbit-rise flex min-h-11 items-center gap-2.5 border-t border-border px-4 py-2 text-sm">
            <Avatar aria-hidden className="size-6 rounded-(--radius-sm)">
              <AvatarFallback className="text-xs">{initials(actor)}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 break-words">{describeHomeActivity(actor, a.action)}</span>
            <time dateTime={a.createdAt.toISOString()} title={exact.format(a.createdAt)} className="ml-auto shrink-0 text-xs text-text-muted tabular-nums">
              {relativeTime(a.createdAt, now)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
