import { t } from "@orbit/core/i18n";
import { canMerge } from "@orbit/module-crm/service";
import { findDuplicatePeople } from "@orbit/module-directory/service";
import { DirectoryTabs } from "@/components/directory/directory-tabs";
import { memberNameMap } from "@/components/directory/members";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { DuplicateGroups } from "../../companies/duplicates/duplicate-groups";

export const instant = false;
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const fullName = (p: { firstName: string; lastName: string | null }) => [p.firstName, p.lastName].filter(Boolean).join(" ");

export default async function DuplicatePeoplePage() {
  const { ctx } = await guardPage("directory.person.read");
  const [found, members] = await Promise.all([findDuplicatePeople(ctx, {}), loadMemberOptions(ctx).catch(() => [])]);
  const owners = memberNameMap(members);
  const groups = found.groups.map((g) => {
    const first = g.records[0];
    return {
      title: t(`directory.duplicates.${g.match}`, { value: (g.match === "email" ? first?.email : first && fullName(first)) ?? "" }),
      count: g.count,
      records: g.records.map((r) => ({
        id: r.id,
        name: fullName(r),
        details: [r.email, r.companyName, owners.get(r.ownerId), t("directory.duplicates.created", { date: DATE.format(r.createdAt) })],
      })),
    };
  });
  return (
    <div className="flex flex-col gap-4">
      <DirectoryTabs active="people" />
      <DuplicateGroups kind="person" groups={groups} truncated={found.truncated} canMerge={canMerge(ctx, "person")} />
    </div>
  );
}
