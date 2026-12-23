import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { buttonVariants } from "@orbit/ui";

/** 404 view for a company that does not exist or is outside the caller's read scope. */
export default function CompanyNotFound() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-2 py-12 text-center">
      <h1 className="text-xl font-semibold">{t("settings.notFound.title")}</h1>
      <p className="text-sm text-text-muted">{t("settings.notFound.body")}</p>
      <Link href="/directory/companies" className={buttonVariants({ variant: "secondary" })}>
        {t("settings.notFound.back", { name: t("directory.companies") })}
      </Link>
    </div>
  );
}
