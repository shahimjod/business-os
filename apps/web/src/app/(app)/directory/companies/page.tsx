import { can } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { customFieldFilters } from "@orbit/core/custom-fields";
import { canMerge } from "@orbit/module-crm/service";
import { companyFieldFilters, companyViewQuery, listCompanies, listIndustries } from "@orbit/module-directory/service";
import { loadCustomFields, loadTimeZone } from "@/components/custom-fields/load";
import { DirectoryTabs } from "@/components/directory/directory-tabs";
import { parseView } from "@/components/directory/parse-view";
import { memberNameMap } from "@/components/directory/members";
import { loadMemberOptions } from "@/lib/directory";
import { loadMenuViews } from "../load-views";
import { guardPage } from "@/lib/settings-guard";
import { CompaniesView } from "./companies-view";
import { toRow } from "./rows";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can: allowed } = await guardPage("directory.company.read");
  const params = await searchParams;
  const parsed = { ...parseView(companyViewQuery, params), ids: undefined }; // only the export takes ids
  const [page, industries, members, menu, customFields, timeZone] = await Promise.all([
    listCompanies(ctx, parsed),
    listIndustries(ctx),
    // Without org.member.read the owner list is empty; owner names then fall back to a dash.
    loadMemberOptions(ctx).catch(() => []),
    loadMenuViews(ctx, "directory.company", companyViewQuery.parse({})),
    loadCustomFields(ctx, "company"),
    loadTimeZone(ctx),
  ]);
  // Filters the list ignored (unknown or archived field or option) are not shown as active.
  const cf = customFieldFilters(customFields.defs, parsed.cf).map((f) => f.entry);
  const view = { ...parsed, cf: cf.length ? cf : undefined };
  const updateScope = can(ctx.grants, "directory.company.update");
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <DirectoryTabs active="companies" />
      <CompaniesView
        title={t("directory.companies")}
        view={view}
        savedViews={menu.views}
        canShareViews={menu.canShare}
        viewsScope={menu.scope}
        rows={page.items.map(toRow)}
        nextCursor={page.nextCursor}
        industries={industries}
        members={members}
        names={Object.fromEntries(memberNameMap(members))}
        me={ctx.userId ?? null}
        ownerOptions={can(ctx.grants, "directory.company.read") === "own" ? ["any", "me"] : ["any", "me", "team"]}
        customFields={customFields}
        fieldFilters={companyFieldFilters}
        canCreate={!!allowed("directory.company.create")}
        openNew={params.new === "1" && !!allowed("directory.company.create")}
        canArchive={!!allowed("directory.company.archive")}
        canMerge={canMerge(ctx, "company")}
        timeZone={timeZone}
        canAssign={updateScope === "all" || updateScope === "team"}
      />
    </div>
  );
}
