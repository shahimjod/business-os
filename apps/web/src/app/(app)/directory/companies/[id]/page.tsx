import Link from "next/link";
import { notFound } from "next/navigation";
import { can as scopeOf, ForbiddenError, NotFoundError, ValidationError } from "@orbit/core";
import { initials } from "@orbit/core/contact";
import { t } from "@orbit/core/i18n";
import { canMerge, getRecordActivities } from "@orbit/module-crm/service";
import { getCompany, getCompanyMerge, listPeople } from "@orbit/module-directory/service";
import { getRecordTimeline } from "@orbit/module-directory/timeline";
import { Avatar, AvatarFallback, Badge, focusRing } from "@orbit/ui";
import { loadCustomFields, loadCustomFieldsAndLabels, recordCustomFields } from "@/components/custom-fields/load";
import { NO_CUSTOM_FIELDS } from "@/components/custom-fields/values";
import { ModuleRecordPage } from "@/components/module/record-page";
import { memberNameMap } from "@/components/directory/members";
import { MergedNotice } from "@/components/directory/merge-dialog";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { AddPerson } from "./add-person";
import { CompanyDetails } from "./company-details";
import { ArchiveButton } from "./company-actions";
import { formFromRow } from "./company-form";
import { RecordActivity } from "@/components/module/record-activity";
import { RecordNotes } from "@/components/crm/record-notes";
import { RecordTasks } from "@/components/crm/record-tasks";
export const instant = false;

/** Company record: details, people and activity. Missing, out-of-scope and malformed ids all 404. */
export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx, can } = await guardPage("directory.company.read");
  const company = await getCompany(ctx, { id }).catch((e: unknown) => {
    if (e instanceof NotFoundError || e instanceof ValidationError) notFound();
    throw e;
  });

  // Independent reads run together. Owner names need org.member.read; without it the page renders with no owner list.
  const subject = { subjectType: "company", subjectId: id } as const;
  const archived = !!company.archivedAt;
  const canAddPerson = company.peopleCount !== null && can("directory.person.create") && !archived;
  const [ownerOptions, peopleShown, timeline, acts, { fields: customFields, labels: customLabels }, personFields, merge] = await Promise.all([
    loadMemberOptions(ctx).catch(() => []),
    company.peopleCount === null ? [] : listPeople(ctx, { company: id, limit: 5 }).then((r) => r.items),
    getRecordTimeline(ctx, { entityType: "company", entityId: id }).catch((e: unknown) => {
      if (e instanceof ForbiddenError || e instanceof NotFoundError) return { items: [] };
      throw e;
    }),
    getRecordActivities(ctx, subject).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    }),
    loadCustomFieldsAndLabels(ctx, "company"),
    canAddPerson ? loadCustomFields(ctx, "person") : NO_CUSTOM_FIELDS,
    archived ? getCompanyMerge(ctx, { id }) : null, // a merged record is always archived
  ]);
  const ownerName = memberNameMap(ownerOptions).get(company.ownerId) ?? null;
  const updateScope = scopeOf(ctx.grants, "directory.company.update");
  const taskScope = scopeOf(ctx.grants, "crm.task.create");

  return (
    <ModuleRecordPage
      breadcrumb={{ label: t("directory.companies"), href: "/directory/companies" }}
      title={company.name}
      avatar={
        <Avatar className="size-10">
          <AvatarFallback>{initials(company.name)}</AvatarFallback>
        </Avatar>
      }
      badge={archived ? <Badge tone="warning">{t("directory.archived")}</Badge> : undefined}
      summary={[company.domain, ownerName, company.industry].filter((s): s is string => !!s)}
      actions={
        // The server refuses to restore a merged record, so it gets no Restore button.
        merge ? (
          <MergedNotice kind="company" id={id} kept={merge.kept} canMerge={canMerge(ctx, "company")} />
        ) : can("directory.company.archive") ? (
          <ArchiveButton id={id} archived={archived} />
        ) : null
      }
      sections={[
        {
          id: "overview",
          label: t("directory.company.overview"),
          content: (
            <CompanyDetails
              id={id}
              initial={formFromRow(company)}
              custom={recordCustomFields(customFields, company.customFields)}
              ownerId={company.ownerId}
              ownerName={ownerName}
              ownerOptions={ownerOptions}
              canEdit={!!updateScope && !archived}
              canAssign={(updateScope === "all" || updateScope === "team") && ownerOptions.length > 0}
            />
          ),
        },
        ...(company.peopleCount === null
          ? []
          : [
              {
                id: "people",
                label: t("directory.company.people"),
                count: company.peopleCount,
                content: (
                  <>
                    <div className="flex h-11 items-center justify-between px-4">
                      <h2 className="text-sm font-medium">{t("directory.company.people")}</h2>
                      <div className="flex items-center gap-2">
                        {canAddPerson && <AddPerson companyId={id} companyName={company.name} customFields={personFields} />}
                        <Link
                          href={`/directory/people?company=${id}`}
                          className={`orbit-transition rounded-(--radius-sm) px-1 text-sm text-accent-text hover:underline ${focusRing}`}
                        >
                          {t("module.viewAll")}
                        </Link>
                      </div>
                    </div>
                    {peopleShown.length === 0 ? (
                      <p className="px-4 pb-4 text-sm text-text-muted">{t("directory.company.peopleEmpty")}</p>
                    ) : (
                      <ul aria-label={t("directory.company.peopleList")} className="divide-y divide-border">
                        {peopleShown.map((p) => (
                          <li key={p.id} className="flex flex-wrap items-baseline gap-x-4 px-4 py-2 text-sm">
                            <Link href={`/directory/people/${p.id}`} className={`rounded-(--radius-sm) font-medium hover:underline ${focusRing}`}>
                              {[p.firstName, p.lastName].filter(Boolean).join(" ")}
                            </Link>
                            {p.email && <span className="text-text-muted">{p.email}</span>}
                            {p.jobTitle && <span className="text-text-muted">{p.jobTitle}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ),
              },
            ]),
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
                    canAssign={(taskScope === "all" || taskScope === "team") && ownerOptions.length > 0}
                    members={ownerOptions}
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
      activity={<RecordActivity items={timeline.items} entity="company" customLabels={customLabels} />}
    />
  );
}
