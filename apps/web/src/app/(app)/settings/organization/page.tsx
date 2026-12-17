import { getOrganization, listCurrencies } from "@orbit/module-org/service";
import { OrganizationForm } from "@/components/settings/organization-form";
import { Forbidden } from "@/components/settings/page-states";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function OrganizationPage() {
  const { ctx, allowed, can } = await guardPage("org.settings.read");
  if (!allowed) return <Forbidden />;
  const [org, currencies] = await Promise.all([getOrganization(ctx, {}), listCurrencies(ctx, {})]);
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")];
  return (
    <OrganizationForm
      org={{ name: org.name, baseCurrency: org.baseCurrency, timeZone: org.timeZone, fiscalYearStartMonth: org.fiscalYearStartMonth }}
      currencies={currencies.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
      timeZones={zones}
      canUpdate={can("org.settings.update")}
    />
  );
}
