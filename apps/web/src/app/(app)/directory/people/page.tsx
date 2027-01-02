import { can as scopeOf } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { customFieldFilters } from "@orbit/core/custom-fields";
import { canMerge } from "@orbit/module-crm/service";
import { getCompany, personFieldFilters, personViewQuery } from "@orbit/module-directory/service";
import { loadCustomFields, loadTimeZone } from "@/components/custom-fields/load";
import { DirectoryTabs } from "@/components/directory/directory-tabs";
import { parseView } from "@/components/directory/parse-view";
import { guardPage } from "@/lib/settings-guard";
import { loadMemberOptions } from "@/lib/directory";
import { loadMenuViews } from "../load-views";
import { loadPeoplePage } from "./load";
import { PeopleView } from "./people-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("directory.person.read");
  const params = await searchParams;
  const parsed = { ...parseView(personViewQuery, params), ids: undefined }; // only the export takes ids
  // An unknown or invisible company is ignored: no filter, no chip.
  const company = parsed.company ? await getCompany(ctx, { id: parsed.company }).catch(() => null) : null;
  const known = company ? parsed : { ...parsed, company: undefined };
  const [page, members, menu, customFields, timeZone] = await Promise.all([
    loadPeoplePage(ctx, known),
    loadMemberOptions(ctx).catch(() => []), // no org.member.read: page renders with an empty owner list
    loadMenuViews(ctx, "directory.person", personViewQuery.parse({})),
    loadCustomFields(ctx, "person"),
    loadTimeZone(ctx),
  ]);
  // Filters the list ignored (unknown or archived field or option) are not shown as active.
  const cf = customFieldFilters(customFields.defs, parsed.cf).map((f) => f.entry);
  const view = { ...known, cf: cf.length ? cf : undefined };
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <h1 className="sr-only">{t("directory.people")}</h1>
      <DirectoryTabs active="people" />
      <PeopleView
        view={view}
        savedViews={menu.views}
        canShareViews={menu.canShare}
        viewsScope={menu.scope}
        defaults={personViewQuery.parse({})}
        items={page.items}
        nextCursor={page.nextCursor}
        companyNames={page.companyNames}
        members={members}
        company={company ? { id: company.id, name: company.name } : null}
        customFields={customFields}
        fieldFilters={personFieldFilters}
        canCreate={can("directory.person.create")}
        openNew={params.new === "1" && can("directory.person.create")}
        canArchive={can("directory.person.archive")}
        canMerge={canMerge(ctx, "person")}
        timeZone={timeZone}
        canUpdate={can("directory.person.update")}
        ownerChoices={scopeOf(ctx.grants, "directory.person.read") === "own" ? (["any", "me"] as const) : (["any", "me", "team"] as const)}
      />
    </div>
  );
}
