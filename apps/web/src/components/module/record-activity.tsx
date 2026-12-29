import { initials } from "@orbit/core/contact";
import { t, en, type MessageKey } from "@orbit/core/i18n";
import { Avatar, AvatarFallback, Badge, EmptyState } from "@orbit/ui";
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
  /** Deal rows only: the reason given when the deal was lost. */
  lostReason?: string;
  /** "activity": a note or task on this record (TimelineItem from the kernel record timeline); absent or "audit": an audit row. */
  source?: "audit" | "activity";
  activity?: {
    kind: "note" | "task";
    text: string | null;
    title: string | null;
    dueDate: string | null;
    completedAt: Date | null;
    ownerId: string;
    ownerName: string | null;
  };
};

export type ActivityEntity = "company" | "person" | "deal";

const isKey = (k: string): k is MessageKey => k in en;
const absolute = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const dayFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/** "2026-12-24" -> "Dec 24, 2026". Date-only values parse as UTC, so format in UTC too. */
export const formatDay = (day: string): string => dayFmt.format(new Date(day));

const DEAL_FIELDS: Record<string, string> = {
  ownerId: "owner",
  pipelineId: "pipeline",
  stageId: "stage",
  companyId: "company",
  personId: "person",
  createdAt: "created",
  archivedAt: "archived",
  closedAt: "closedAt",
  amount: "amount",
  currency: "currency",
  name: "name",
  expectedCloseDate: "expectedCloseDate",
  lostReason: "lostReason",
  status: "status",
};

/** Translated field label; unknown fields fall back to a readable generic label. `custom` maps a custom field key to its label. */
export function fieldLabel(f: string, entity: ActivityEntity = "company", custom: Record<string, string> = {}): string {
  if (f.startsWith("customFields.")) {
    const key = f.slice("customFields.".length);
    // Own keys only: a field key such as "constructor" must not resolve through Object.prototype.
    return Object.hasOwn(custom, key) ? custom[key]! : t(entity === "deal" ? "crm.deal.field.unknown" : "directory.field.unknown");
  }
  if (entity === "deal") {
    const k = `crm.deal.field.${DEAL_FIELDS[f] ?? f}`;
    return isKey(k) ? t(k) : t("crm.deal.field.unknown");
  }
  if (f === "ownerId") return t("directory.field.owner");
  if (f === "createdAt") return t("directory.field.created");
  if (f === "archivedAt") return t("directory.archived");
  const k = `directory.field.${f}`;
  return isKey(k) ? t(k) : t("directory.field.unknown");
}

const FALLBACK_ACTION = {
  company: "directory.company.activity.other",
  person: "directory.person.action.other",
  deal: "crm.deal.activity.fallback",
} as const satisfies Record<ActivityEntity, MessageKey>;

/** "company.updated" -> "updated" sentence; unknown actions fall back instead of crashing. */
export function describeAction(entity: ActivityEntity, action: string): string {
  if (entity === "deal") {
    const k = `crm.deal.activity.${action.replace(/^deal\./, "")}`;
    return isKey(k) && k !== "crm.deal.activity.other" ? t(k) : t("crm.deal.activity.fallback");
  }
  if (entity === "company") {
    // Only company.* actions pick a sentence: "note.created" must not read as "created this record".
    const k = `directory.company.activity.${action.startsWith("company.") ? action.slice(8) : ""}`;
    return t(isKey(k) ? k : FALLBACK_ACTION.company);
  }
  const k = `directory.person.action.${action.replace(/^person\./, "")}`;
  return isKey(k) ? t(k) : t("directory.person.action.other");
}

/** Complete Home feed sentence; an action without its own `activity.*` string reads "made a change". */
export function describeHomeActivity(actor: string, action: string): string {
  const key = `activity.${action}`;
  return isKey(key) ? t(key, { actor }) : t("activity.other", { actor });
}

/** Activity sentence: "Ada added a note" / "Ada added a task". */
const activitySentence = (a: NonNullable<ActivityItem["activity"]>, actor: string): string =>
  t(a.kind === "note" ? "timeline.note.added" : "timeline.task.added", { actor });

/** Note text or task title, due date and done badge. Plain text only: React escapes it, never HTML. */
function ActivityDetail({ a }: { a: NonNullable<ActivityItem["activity"]> }) {
  if (a.kind === "note") return <p className="line-clamp-4 whitespace-pre-wrap break-words">{a.text}</p>;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="min-w-0 break-words font-medium">{a.title}</span>
      {a.dueDate && <span className="text-text-muted tabular-nums">{t("timeline.task.due", { date: formatDay(a.dueDate) })}</span>}
      {a.completedAt && <Badge tone="success">{t("crm.task.done")}</Badge>}
    </p>
  );
}

/** Record timeline for record pages (company, person and deal): audit history plus notes and tasks. */
export function RecordActivity({ items, entity, customLabels, now = new Date() }: { items: ActivityItem[]; entity: ActivityEntity; customLabels?: Record<string, string>; now?: Date }) {
  if (items.length === 0) {
    const title =
      entity === "company" ? "directory.company.activityEmpty" : entity === "person" ? "directory.person.activityEmpty" : "crm.deal.activityEmpty";
    return <EmptyState title={t(title)} />;
  }
  const actorKey =
    entity === "company" ? "directory.company.activitySystem" : entity === "person" ? "directory.person.unknownActor" : "crm.deal.activitySystem";
  return (
    <ol aria-label={t(entity === "deal" ? "crm.deal.activityList" : "directory.company.activityList")} className="flex flex-col divide-y divide-border">
      {items.map((i) => {
        const actor = i.actorName ?? t(actorKey);
        const fields = i.changedFields.map((f) => fieldLabel(f, entity, customLabels)).join(", ");
        const act = i.source === "activity" ? i.activity : undefined;
        return (
          <li key={i.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
            <div className="flex items-center gap-2">
              <Avatar aria-hidden className="size-6 rounded-(--radius-sm)">
                <AvatarFallback className="text-xs">{initials(actor)}</AvatarFallback>
              </Avatar>
              <p className="min-w-0">
                {act ? (
                  activitySentence(act, actor)
                ) : entity === "company" ? (
                  <>
                    <span className="font-medium">{actor}</span> {describeAction(entity, i.action)}
                  </>
                ) : entity === "person" ? (
                  t("directory.person.activityBy", { actor, action: describeAction(entity, i.action) })
                ) : (
                  t("crm.deal.activityBy", { actor, action: describeAction(entity, i.action) })
                )}
              </p>
            </div>
            {act && <ActivityDetail a={act} />}
            {i.lostReason && <p className="whitespace-pre-wrap break-words">{t("crm.deal.activityLostReason", { reason: i.lostReason })}</p>}
            {i.changedFields.length > 0 && !i.action.endsWith(".created") && (
              <p className="text-text-muted">
                {entity === "company"
                  ? t("directory.company.activityChanged", { fields })
                  : entity === "person"
                    ? t("directory.person.changed", { fields })
                    : t("crm.deal.activityChanged", { fields })}
              </p>
            )}
            <time dateTime={i.createdAt.toISOString()} title={absolute.format(i.createdAt)} className="text-xs text-text-muted tabular-nums">
              {relativeTime(i.createdAt, now)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
