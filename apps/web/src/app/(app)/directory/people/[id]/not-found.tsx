import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { buttonVariants } from "@orbit/ui";

/** 404 for a person that does not exist or is out of the caller's scope (both look the same). */
export default function PersonNotFound() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-2 py-12 text-center">
      <h1 className="text-xl font-semibold">{t("directory.person.notFoundTitle")}</h1>
      <p className="text-sm text-text-muted">{t("settings.notFound.body")}</p>
      <Link href="/directory/people" className={buttonVariants({ variant: "secondary" })}>
        {t("settings.notFound.back", { name: t("directory.people") })}
      </Link>
    </div>
  );
}
