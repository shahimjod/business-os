import { currentZoneName, getOrganization, listCurrencies, timeZones } from "@orbit/module-org/service";
import { OrganizationForm } from "@/components/settings/organization-form";
import { BuiltFor } from "@/components/shell/shown-org";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function OrganizationPage() {
  const { ctx, can } = await guardPage("org.settings.read");
  const [org, currencies] = await Promise.all([getOrganization(ctx, {}), listCurrencies(ctx, {})]);
  return (
    <BuiltFor tenantId={ctx.tenantId}>
      <OrganizationForm
        org={{ name: org.name, baseCurrency: org.baseCurrency, timeZone: currentZoneName(org.timeZone), fiscalYearStartMonth: org.fiscalYearStartMonth }}
        currencies={currencies.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
        timeZones={timeZones}
        canUpdate={can("org.settings.update")}
      />
    </BuiltFor>
  );
}
