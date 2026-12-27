import Link from "next/link";
import { notFound } from "next/navigation";
import { can as scopeOf, NotFoundError } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { canMerge, getRecordActivities } from "@orbit/module-crm/service";
import { getCompany, getPerson, getPersonMerge } from "@orbit/module-directory/service";
import { getRecordTimeline } from "@orbit/module-directory/timeline";
import { Avatar, AvatarFallback, Badge, EmptyState, focusRing } from "@orbit/ui";
import { loadCustomFieldsAndLabels, recordCustomFields } from "@/components/custom-fields/load";
import { ModuleRecordPage } from "@/components/module/record-page";
import { initials } from "@orbit/core/contact";
import { memberNameMap } from "@/components/directory/members";
import { MergedNotice } from "@/components/directory/merge-dialog";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { ArchiveButton, PersonDetails } from "./person-view";
import { RecordActivity } from "@/components/module/record-activity";
import { RecordNotes } from "@/components/crm/record-notes";
import { RecordTasks } from "@/components/crm/record-tasks";

export const instant = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const orNull = async <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

export default async function PersonPage({ params }: PageProps<"/directory/people/[id]">) {
  const { id } = await params;
  const { ctx, can } = await guardPage("directory.person.read");
  if (!UUID.test(id)) notFound();
  const person = await getPerson(ctx, { id }).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  // Independent reads run together. Without org.member.read the owner list is empty; the page still renders.
  const subject = { subjectType: "person", subjectId: id } as const;
  const [memberOptions, company, timeline, acts, { fields: customFields, labels: customLabels }, merge] = await Promise.all([
    orNull(loadMemberOptions(ctx)),
    person.companyId && can("directory.company.read") ? orNull(getCompany(ctx, { id: person.companyId })) : null,
    orNull(getRecordTimeline(ctx, { entityType: "person", entityId: id })),
    getRecordActivities(ctx, subject).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    }),
    loadCustomFieldsAndLabels(ctx, "person"),
    person.archivedAt ? getPersonMerge(ctx, { id }) : null, // a merged record is always archived
  ]);
  const owners = memberOptions ?? [];
  const ownerName = memberNameMap(owners).get(person.ownerId) ?? null;

  const name = [person.firstName, person.lastName].filter(Boolean).join(" ");
  const archived = !!person.archivedAt;
  const canEdit = can("directory.person.update") && !archived;
  const taskScope = scopeOf(ctx.grants, "crm.task.create");
  const companyHref = person.companyId ? `/directory/companies/${person.companyId}` : null;

  return (
    <ModuleRecordPage
      breadcrumb={{ label: t("directory.people"), href: "/directory/people" }}
      title={name}
      avatar={
        <Avatar aria-hidden className="size-12">
          <AvatarFallback className="text-sm">{initials(name)}</AvatarFallback>
        </Avatar>
      }
      badge={archived ? <Badge>{t("directory.archived")}</Badge> : undefined}
      summary={[person.jobTitle, person.companyName, ownerName].filter((s): s is string => !!s)}
      actions={
        // The server refuses to restore a merged record, so it gets no Restore button.
        merge ? (
          <MergedNotice kind="person" id={id} kept={merge.kept} canMerge={canMerge(ctx, "person")} />
        ) : can("directory.person.archive") ? (
          <ArchiveButton id={id} archived={archived} />
        ) : null
      }
      sections={[
        {
          id: "overview",
          label: t("directory.person.overview"),
          content: (
            <PersonDetails
              person={{
                id,
                firstName: person.firstName,
                lastName: person.lastName,
                email: person.email,
                phone: person.phone,
                jobTitle: person.jobTitle,
                companyId: person.companyId,
                companyName: person.companyName,
                ownerId: person.ownerId,
              }}
              custom={recordCustomFields(customFields, person.customFields)}
              ownerName={ownerName}
              owners={owners}
              canEdit={canEdit}
            />
          ),
        },
        {
          id: "company",
          label: t("directory.person.company"),
          content: (
            <div>
              <h2 className="flex h-11 items-center px-4 text-sm font-medium">{t("directory.person.company")}</h2>
              <div className="border-t border-border">
                {companyHref ? (
                  <div className="flex flex-col gap-1 p-4 text-sm">
                    {company ? (
                      <Link href={companyHref} className={`font-medium text-accent-text underline ${focusRing}`}>
                        {company.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{person.companyName ?? t("directory.person.noCompany")}</span>
                    )}
                    {company?.domain && <span className="text-text-muted">{company.domain}</span>}
                  </div>
                ) : (
                  <EmptyState title={t("directory.person.noCompany")} description={t("directory.person.noCompanyBody")} />
                )}
              </div>
            </div>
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
                    canAssign={(taskScope === "all" || taskScope === "team") && owners.length > 0}
                    members={owners}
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
     activity={timeline ? <RecordActivity items={timeline.items} entity="person" customLabels={customLabels} /> : undefined}
    />
  );
}
