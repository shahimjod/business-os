import { t } from "@orbit/core/i18n";
import { listTaxRates } from "@orbit/module-org/service";
import { Forbidden, NotFound } from "@/components/settings/page-states";
import { toTaxRateRow } from "@/components/settings/rows";
import { TaxRatesView } from "@/components/settings/tax-rates-view";
import { guardPage } from "@/lib/settings-guard";

export const instant = false;

/** Deep link to a tax rate's edit sheet. Rows are read under RLS, so another tenant's id is simply not there. */
export default async function TaxRateEditPage({ params }: PageProps<"/settings/tax-rates/[id]">) {
  const { id } = await params;
  const { ctx, allowed, can } = await guardPage("org.settings.read");
  if (!allowed) return <Forbidden />;
  const rates = await listTaxRates(ctx, {});
  if (!rates.some((r) => r.id === id)) return <NotFound backHref="/settings/tax-rates" backLabel={t("tax.title")} />;
  return <TaxRatesView rates={rates.map(toTaxRateRow)} canManage={can("org.tax.manage")} initialEditId={id} />;
}
