"use client";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { PageHeader } from "@/components/settings/page-states";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { setupBooksAction } from "./actions";
import { BooksFields } from "./books-fields";
import { emptyBooksForm } from "./books-form";
import { monthName } from "./dates";

export function BooksSetup({ currency, fiscalYearStartMonth, canManageTax }: { currency: string; fiscalYearStartMonth: number; canManageTax: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const setupBooks = useOrgAction(setupBooksAction);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title={t("finance.setup.title")} subtitle={t("finance.setup.subtitle")} />
      <div className="rounded-(--radius-md) border border-border bg-surface-1 p-4">
        <BooksFields
          initial={emptyBooksForm}
          savedCountry={null}
          canManageTax={canManageTax}
          submitLabel={t("finance.setup.submit")}
          save={setupBooks}
          onSaved={() => {
            toast({ title: t("finance.setup.done") });
            router.refresh();
          }}
        >
          <div role="note" className="flex flex-col gap-2 rounded-(--radius-md) border border-border bg-surface-2 p-3 text-sm">
            <dl className="flex flex-wrap gap-x-8 gap-y-2">
              <div>
                <dt className="text-text-muted">{t("finance.books.currency")}</dt>
                <dd className="font-medium">{currency}</dd>
              </div>
              <div>
                <dt className="text-text-muted">{t("finance.books.fiscalYear")}</dt>
                <dd className="font-medium">{monthName(fiscalYearStartMonth)}</dd>
              </div>
            </dl>
            <p>{t("finance.setup.fixed")}</p>
          </div>
        </BooksFields>
      </div>
    </div>
  );
}
