import { can as scopeOf } from "@orbit/core";
import { customFieldFilters } from "@orbit/core/custom-fields";
import { t } from "@orbit/core/i18n";
import { dealViewQuery, listPipelines } from "@orbit/module-crm/service";
import { getCompany } from "@orbit/module-directory/service";
import { DealTabs } from "@/components/crm/deal-tabs";
import { loadCustomFields } from "@/components/custom-fields/load";
import { parseView } from "@/components/directory/parse-view";
import { loadMemberOptions } from "@/lib/directory";
import { guardPage } from "@/lib/settings-guard";
import { DealsView } from "./deals-view";
import { loadCurrencies, loadDealsPage } from "./load";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function DealsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx, can } = await guardPage("crm.deal.read");
  const sp = await searchParams;
  const parsed = parseView(dealViewQuery, sp);
  const customFields = await loadCustomFields(ctx, "deal");
  // Only the filters the service applies are shown as active.
  const cf = customFieldFilters(customFields.defs, parsed.cf).map((f) => f.entry);
  // An unknown or invisible company filter is dropped, for the rows as well: the list and its export show the same deals.
  const company = parsed.company ? await getCompany(ctx, { id: parsed.company }).catch(() => null) : null;
  const view = { ...parsed, company: company?.id, cf: cf.length ? cf : undefined };
  const [page, members, pipelines, currencies] = await Promise.all([
    loadDealsPage(ctx, view),
    loadMemberOptions(ctx).catch(() => []), // no org.member.read: page renders with an empty owner list
    listPipelines(ctx, {}),
    loadCurrencies(ctx),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t("crm.deals")}</h1>
      <DealTabs active="list" />
      <DealsView
        view={view}
        defaults={dealViewQuery.parse({})}
        items={page.items}
        nextCursor={page.nextCursor}
        today={page.today}
        members={members}
        pipelines={pipelines}
        currencies={currencies}
        customFields={customFields}
        companyChip={company ? { id: company.id, name: company.name } : null}
        canCreate={can("crm.deal.create")}
        canCreateLinks={{ company: can("directory.company.create"), person: can("directory.person.create") }}
        openNew={sp.new === "1"}
        ownerChoices={scopeOf(ctx.grants, "crm.deal.read") === "own" ? (["any", "me"] as const) : (["any", "me", "team"] as const)}
      />
    </div>
  );
}
