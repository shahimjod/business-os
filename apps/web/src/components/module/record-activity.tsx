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

/** Up to two initials for the avatar ("Ada Lovelace" -> "AL"). Local on purpose: @/lib/home pulls in the database driver. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join("") || "?";
}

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

/** Translated field label; unknown fields fall back to a readable generic label. */
export function fieldLabel(f: string, entity: ActivityEntity = "company"): string {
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

/** Complete Home feed sentence: org activity keys first, then the shared record-activity sentences. */
export function describeHomeActivity(actor: string, action: string): string {
  const key = `activity.${action}`;
  if (isKey(key)) return t(key, { actor });
  const entity = action.split(".")[0];
  if (entity === "company" || entity === "person") {
    return t("activity.by", { actor, action: describeAction(entity, action) });
  }
  return t("activity.other", { actor });
}

/** Activity sentence: "Ada added a note" / "Ada created a task". */
const activitySentence = (a: NonNullable<ActivityItem["activity"]>, actor: string): string =>
  t(a.kind === "note" ? "timeline.note.added" : "timeline.task.added", { actor });

/** Note text or task title, due date and done badge. Plain text only: React escapes it, never HTML. */
function ActivityDetail({ a }: { a: NonNullable<ActivityItem["activity"]> }) {
  if (a.kind === "note") return <p className="line-clamp-4 whitespace-pre-wrap break-words">{a.text}</p>;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-medium">{a.title}</span>
      {a.dueDate && <span className="text-text-muted tabular-nums">{t("timeline.task.due", { date: formatDay(a.dueDate) })}</span>}
      {a.completedAt && <Badge tone="success">{t("crm.task.done")}</Badge>}
    </p>
  );
}

/** Record timeline for record pages (company, person and deal): audit history plus notes and tasks. */
export function RecordActivity({ items, entity, now = new Date() }: { items: ActivityItem[]; entity: ActivityEntity; now?: Date }) {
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
        const fields = i.changedFields.map((f) => fieldLabel(f, entity)).join(", ");
        const act = i.source === "activity" ? i.activity : undefined;
        return (
          <li key={i.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
            <div className="flex items-center gap-2">
              <Avatar aria-hidden className="size-6 rounded-(--radius-sm)">
                <AvatarFallback className="text-xs">{initials(actor)}</AvatarFallback>
              </Avatar>
              <p className="min-w-0 truncate">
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