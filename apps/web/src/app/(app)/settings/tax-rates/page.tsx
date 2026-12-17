import { listTaxRates } from "@orbit/module-org/service";
import { Forbidden } from "@/components/settings/page-states";
import { toTaxRateRow } from "@/components/settings/rows";
import { TaxRatesView } from "@/components/settings/tax-rates-view";
import { guardPage } from "@/lib/settings-guard";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function TaxRatesPage() {
  const { ctx, allowed, can } = await guardPage("org.settings.read");
  if (!allowed) return <Forbidden />;
  const rates = await listTaxRates(ctx, {});
  return <TaxRatesView rates={rates.map(toTaxRateRow)} canManage={can("org.tax.manage")} />;
}
