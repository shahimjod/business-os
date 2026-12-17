import { getOrganization, listCurrencies } from "@orbit/module-org/service";
import { CurrenciesView } from "@/components/settings/currencies-view";
import { Forbidden } from "@/components/settings/page-states";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function CurrenciesPage() {
  const { ctx, allowed, can } = await guardPage("org.settings.read");
  if (!allowed) return <Forbidden />;
  const [currencies, org] = await Promise.all([listCurrencies(ctx, {}), getOrganization(ctx, {})]);
  return (
    <CurrenciesView
      currencies={currencies.map(({ code, name, enabled }) => ({ code, name, enabled }))}
      baseCurrency={org.baseCurrency}
      canManage={can("org.currency.manage")}
    />
  );
}
