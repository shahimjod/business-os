import { t } from "@orbit/core/i18n";
import { canMerge } from "@orbit/module-crm/service";
import { findDuplicateCompanies } from "@orbit/module-directory/service";
import { DirectoryTabs } from "@/components/directory/directory-tabs";
import { memberNameMap } from "@/components/directory/members";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { DuplicateGroups } from "./duplicate-groups";

export const instant = false;
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function DuplicateCompaniesPage() {
  const { ctx } = await guardPage("directory.company.read");
  const [found, members] = await Promise.all([findDuplicateCompanies(ctx, {}), loadMemberOptions(ctx).catch(() => [])]);
  const owners = memberNameMap(members);
  const groups = found.groups.map((g) => ({
    title: t(`directory.duplicates.${g.match}`, { value: (g.match === "domain" ? g.records[0]?.domain : g.records[0]?.name) ?? "" }),
    count: g.count,
    records: g.records.map((r) => ({
      id: r.id,
      name: r.name,
      details: [r.domain, owners.get(r.ownerId), t("directory.duplicates.created", { date: DATE.format(r.createdAt) })],
    })),
  }));
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <DirectoryTabs active="companies" />
      <DuplicateGroups kind="company" groups={groups} truncated={found.truncated} canMerge={canMerge(ctx, "company")} />
    </div>
  );
}
