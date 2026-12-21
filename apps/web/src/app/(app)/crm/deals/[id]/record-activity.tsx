import { t, en, type MessageKey } from "@orbit/core/i18n";
import { Avatar, AvatarFallback, EmptyState } from "@orbit/ui";
import { initials } from "@/lib/home";

export type ActivityItem = { id: string; action: string; actorName: string | null; createdAt: Date; changedFields: string[] };

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** "deal.owner_changed" -> "changed the owner"; unknown actions fall back to the raw action name. */
function describe(action: string): string {
  const key = `crm.deal.activity.${action.replace(/^deal\./, "")}`;
  return key in en ? t(key as MessageKey) : t("crm.deal.activity.other", { action });
}

export function RecordActivity({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) return <EmptyState title={t("crm.deal.activityEmpty")} />;
  return (
    <ol aria-label={t("crm.deal.activityList")} className="flex flex-col divide-y divide-border border-t border-border">
      {items.map((a) => {
        const actor = a.actorName ?? t("crm.deal.activitySystem");
        return (
          <li key={a.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
            <div className="flex items-center gap-2">
              <Avatar aria-hidden className="size-6 rounded-(--radius-sm)">
                <AvatarFallback className="text-xs">{initials(actor)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 truncate">{t("directory.person.activityBy", { actor, action: describe(a.action) })}</span>
            </div>
            {a.changedFields.length > 0 && (
              <p className="text-text-muted">{t("crm.deal.activityChanged", { fields: a.changedFields.join(", ") })}</p>
            )}
            <time dateTime={a.createdAt.toISOString()} className="text-xs text-text-muted tabular-nums">
              {when.format(a.createdAt)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
