import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { buttonVariants } from "@orbit/ui";

export default function JournalEntryNotFound() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-2 py-12 text-center">
      <h1 className="text-xl font-semibold">{t("finance.entry.notFound.title")}</h1>
      <p className="text-sm text-text-muted">{t("finance.entry.notFound.body")}</p>
      <Link href="/finance/journal" className={buttonVariants({ variant: "secondary" })}>
        {t("finance.entry.notFound.back")}
      </Link>
    </div>
  );
}
