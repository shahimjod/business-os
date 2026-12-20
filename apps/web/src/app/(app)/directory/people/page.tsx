import { can as scopeOf } from "@orbit/core";
import { t } from "@orbit/core/i18n";
import { getCompany, personViewQuery } from "@orbit/module-directory/service";
import { DirectoryTabs } from "@/components/directory/directory-tabs";
import { parseView } from "@/components/directory/parse-view";
import { guardPage } from "@/lib/settings-guard";
import { loadMemberOptions } from "@/lib/directory";
import { loadPeoplePage } from "./load";
import { PeopleView } from "./people-view";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("directory.person.read");
  const view = parseView(personViewQuery, await searchParams);
  const [page, members, company] = await Promise.all([
    loadPeoplePage(ctx, view),
    loadMemberOptions(ctx).catch(() => []), // no org.member.read: page renders with an empty owner list
    view.company ? getCompany(ctx, { id: view.company }).catch(() => null) : null, // NotFound: ignore the param
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t("directory.people")}</h1>
      <DirectoryTabs active="people" />
      <PeopleView
        key={JSON.stringify(view)}
        view={view}
        defaults={personViewQuery.parse({})}
        items={page.items}
        nextCursor={page.nextCursor}
        companyNames={page.companyNames}
        members={members}
        company={company ? { id: company.id, name: company.name } : null}
        canCreate={can("directory.person.create")}
        canArchive={can("directory.person.archive")}
        canUpdate={can("directory.person.update")}
        ownerChoices={scopeOf(ctx.grants, "directory.person.read") === "own" ? (["any", "me"] as const) : (["any", "me", "team"] as const)}
      />
    </div>
  );
}
