import { t, en, type MessageKey } from "@orbit/core/i18n";
import { relativeTime } from "./relative-time";

export type ActivityItem = {
  id: string;
  /** Audit action such as "company.updated"; the part after the dot picks the sentence. */
  action: string;
  actorName: string | null;
  createdAt: Date;
  changedFields: string[];
  before?: unknown;
  after?: unknown;
};

const key = (k: string, fallback: MessageKey): MessageKey => (k in en ? (k as MessageKey) : fallback);
const verb = (action: string) => t(key(`directory.company.activity.${action.split(".")[1] ?? ""}`, "directory.company.activity.other"));
const fieldLabel = (f: string) => (f === "ownerId" ? t("directory.field.owner") : `directory.field.${f}` in en ? t(`directory.field.${f}` as MessageKey) : f);

/** Audit history as a list. Shared by record pages (company now, person later); renders values only when the API sent them. */
export function RecordActivity({ items, now = new Date() }: { items: ActivityItem[]; now?: Date }) {
  if (items.length === 0) return <p className="px-4 pb-4 text-sm text-text-muted">{t("directory.company.activityEmpty")}</p>;
  return (
    <ol aria-label={t("directory.company.activityList")} className="flex flex-col divide-y divide-border">
      {items.map((i) => (
        <li key={i.id} className="flex flex-col gap-0.5 px-4 py-3 text-sm">
          <p>
            <span className="font-medium">{i.actorName ?? t("directory.company.activitySystem")}</span> {verb(i.action)}
          </p>
          {i.changedFields.length > 0 && (
            <p className="text-text-muted">{t("directory.company.activityChanged", { fields: i.changedFields.map(fieldLabel).join(", ") })}</p>
          )}
          <time dateTime={i.createdAt.toISOString()} className="text-xs text-text-muted tabular-nums">
            {relativeTime(i.createdAt, now)}
          </time>
        </li>
      ))}
    </ol>
  );
}
