import { t } from "@orbit/core/i18n";
import { getBooks } from "@orbit/module-finance/service";
import { getOrganization } from "@orbit/module-org/service";
import { EmptyState } from "@orbit/ui";
import { currentFiscalYear } from "@/components/finance/books-form";
import { BooksOverview } from "@/components/finance/books-overview";
import { BooksSetup } from "@/components/finance/books-setup";
import { guardFinance } from "@/components/finance/guard";
import { BuiltFor } from "@/components/shell/shown-org";
import { guardPage } from "@/lib/settings-guard";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function FinancePage() {
  const { ctx, can } = await guardFinance();
  const canManage = can("finance.books.manage");
  if (canManage) await guardPage("org.settings.read"); // setup and editing show the settings of the organization
  const books = await getBooks(ctx, {});
  if (!books && !canManage) {
    return (
      <div className="mx-auto w-full max-w-2xl rounded-(--radius-md) border border-border bg-surface-1">
        <h1 className="sr-only">{t("nav.finance")}</h1>
        <EmptyState title={t("finance.notSetUp.title")} description={t("finance.notSetUp.body")} />
      </div>
    );
  }
  const org = canManage ? await getOrganization(ctx, {}) : null;
  // Setup and settings name no record, so they are bound to the organization they were built for.
  return (
    <BuiltFor tenantId={ctx.tenantId}>
      {books ? (
        <BooksOverview books={books} fiscalYear={org && currentFiscalYear(org.timeZone, books.fiscalYearStartMonth)} canManageTax={can("org.tax.manage")} />
      ) : (
        <BooksSetup currency={org!.baseCurrency} fiscalYearStartMonth={org!.fiscalYearStartMonth} canManageTax={can("org.tax.manage")} />
      )}
    </BuiltFor>
  );
}
