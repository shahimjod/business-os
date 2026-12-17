import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { buttonVariants } from "@orbit/ui";

/** 404 view for a tax rate that does not exist in the active organization (RLS hides other tenants' rows). */
export default function TaxRateNotFound() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-2 py-12 text-center">
      <h1 className="text-xl font-semibold">{t("settings.notFound.title")}</h1>
      <p className="text-sm text-text-muted">{t("settings.notFound.body")}</p>
      <Link href="/settings/tax-rates" className={buttonVariants({ variant: "secondary" })}>
        {t("settings.notFound.back", { name: t("tax.title") })}
      </Link>
    </div>
  );
}
