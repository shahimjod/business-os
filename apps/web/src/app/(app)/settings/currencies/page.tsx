import { getOrganization, listCurrencies } from "@orbit/module-org/service";
import { CurrenciesView } from "@/components/settings/currencies-view";
import { BuiltFor } from "@/components/shell/shown-org";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

export default async function CurrenciesPage() {
  const { ctx, can } = await guardPage("org.settings.read");
  const [currencies, org] = await Promise.all([listCurrencies(ctx, {}), getOrganization(ctx, {})]);
  return (
    <BuiltFor tenantId={ctx.tenantId}>
      <CurrenciesView
        currencies={currencies.map(({ code, name, enabled }) => ({ code, name, enabled }))}
        baseCurrency={org.baseCurrency}
        canManage={can("org.currency.manage")}
      />
    </BuiltFor>
  );
}
