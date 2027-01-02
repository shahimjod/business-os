import { notFound } from "next/navigation";
import { can as scopeOf, ForbiddenError, NotFoundError, ValidationError } from "@orbit/core";
import { t, type MessageKey } from "@orbit/core/i18n";
import { getDeal, getRecordActivities } from "@orbit/module-crm/service";
import { getDealTimeline } from "@orbit/module-crm/timeline";
import { getCompany, getPerson } from "@orbit/module-directory/service";
import { Avatar, AvatarFallback, Badge } from "@orbit/ui";
import { createLinks } from "@/components/crm/link-options";
import { formatAmount } from "@/components/crm/money";
import { RecordNotes } from "@/components/crm/record-notes";
import { RecordTasks } from "@/components/crm/record-tasks";
import { loadCustomFieldsAndLabels, recordCustomFields } from "@/components/custom-fields/load";
import { memberNameMap } from "@/components/directory/members";
import { RecordActivity } from "@/components/module/record-activity";
import { ModuleRecordPage } from "@/components/module/record-page";
import { loadMemberOptions } from "@/lib/directory";
import { initials } from "@orbit/core/contact";
import { guardPage } from "@/lib/settings-guard";
import { loadCurrencies } from "../load";
import { DealActions } from "./deal-actions";
import { DealDetails } from "./deal-details";
import { withDealCurrency } from "./deal-form";

export const instant = false;

/** Deal record. Missing, out-of-scope and malformed ids all 404. */
export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx, can } = await guardPage("crm.deal.read");
  const deal = await getDeal(ctx, { id }).catch((e: unknown) => {
    if (e instanceof NotFoundError || e instanceof ValidationError) notFound();
    throw e;
  });
  const subject = { subjectType: "deal", subjectId: id } as const;
  const [members, currencies, { fields: customFields, labels: customLabels }, timeline, acts] = await Promise.all([
    loadMemberOptions(ctx).catch(() => []),
    loadCurrencies(ctx),
    loadCustomFieldsAndLabels(ctx, "deal"),
    getDealTimeline(ctx, { dealId: id }).catch((e: unknown) => {
      if (e instanceof ForbiddenError || e instanceof NotFoundError) return { items: [] };
      throw e;
    }),
    getRecordActivities(ctx, subject).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    }),
  ]);
  // A linked record keeps its name on the deal after it is archived, so it needs the mark here. Ids are null when unreadable.
  const [companyArchived, personArchived] = await Promise.all([
    deal.companyId ? getCompany(ctx, { id: deal.companyId }).then((c) => !!c.archivedAt) : false,
    deal.personId ? getPerson(ctx, { id: deal.personId }).then((p) => !!p.archivedAt) : false,
  ]);
  const archived = !!deal.archivedAt;
  const taskScope = scopeOf(ctx.grants, "crm.task.create");
  const ownerName = memberNameMap(members).get(deal.ownerId) ?? null;
  // The deal's own stage may be archived: keep it selectable so the select shows it.
  const stages = deal.pipeline.stages.some((s) => s.id === deal.stageId) ? deal.pipeline.stages : [deal.stage, ...deal.pipeline.stages];
  const badge = archived ? (
    <Badge tone="warning">{t("crm.deal.archived")}</Badge>
  ) : deal.status === "open" ? undefined : (
    <Badge tone={deal.status === "won" ? "success" : "danger"}>{t(`crm.deal.status.${deal.status}` as MessageKey)}</Badge>
  );

  return (
    <ModuleRecordPage
      breadcrumb={{ label: t("crm.deals"), href: "/crm/deals" }}
      title={deal.name}
      avatar={
        <Avatar aria-hidden className="size-12">
          <AvatarFallback className="text-sm">{initials(deal.name)}</AvatarFallback>
        </Avatar>
      }
      badge={badge}
      summary={[formatAmount(deal.amount, deal.currency), deal.stage.name, deal.companyName].filter((s): s is string => !!s)}
      actions={
        <DealActions
          id={id}
          stageId={deal.stageId}
          status={deal.status}
          archived={archived}
          canChange={deal.canChange}
          // canChange is false once archived, so Restore needs only the permission; the service enforces scope.
          canArchive={can("crm.deal.archive") && (archived || deal.canChange)}
        />
      }
      sections={[
        {
          id: "overview",
          label: t("crm.deal.overview"),
          content: (
            <>
              <DealDetails
                deal={{
                  id,
                  name: deal.name,
                  amount: deal.amount,
                  currency: deal.currency,
                  expectedCloseDate: deal.expectedCloseDate,
                  stageId: deal.stageId,
                  open: deal.status === "open" && !archived,
                  company: { id: deal.companyId, name: deal.companyName, archived: companyArchived },
                  person: { id: deal.personId, name: deal.personName, archived: personArchived },
                  // Only the edit form needs it; other readers are not told.
                  companyHidden: deal.canChange && deal.companyHidden,
                }}
                today={deal.today}
                canCreateLinks={createLinks(can)}
                stages={stages}
                custom={recordCustomFields(customFields, deal.customFields as Record<string, unknown>)}
                ownerName={ownerName}
                currencies={withDealCurrency(currencies.codes, deal.currency)}
                canEdit={deal.canChange && !archived}
              />
              {deal.status === "lost" && deal.lostReason && (
                <dl className="border-t border-border px-4 py-3 text-sm">
                  <dt className="text-text-muted">{t("crm.deal.field.lostReason")}</dt>
                  <dd className="whitespace-pre-wrap break-words">{deal.lostReason}</dd>
                </dl>
              )}
            </>
          ),
        },
        ...(acts?.tasks
          ? [
              {
                id: "tasks",
                label: t("module.section.tasks"),
                count: acts.tasks.openCount,
                content: (
                  <RecordTasks
                    subject={subject}
                    tasks={acts.tasks.items}
                    openCount={acts.tasks.openCount}
                    canCreate={can("crm.task.create")}
                    canAssign={(taskScope === "all" || taskScope === "team") && members.length > 0}
                    members={members}
                    archived={archived}
                    today={acts.today}
                  />
                ),
              },
            ]
          : []),
        ...(acts?.notes
          ? [
              {
                id: "notes",
                label: t("module.section.notes"),
                count: acts.notes.count,
                content: <RecordNotes subject={subject} notes={acts.notes.items} count={acts.notes.count} canCreate={can("crm.note.create")} archived={archived} />,
              },
            ]
          : []),
      ]}
      activity={<RecordActivity items={timeline.items} entity="deal" customLabels={customLabels} />}
    />
  );
}
