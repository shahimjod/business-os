import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { buttonVariants, EmptyState } from "@orbit/ui";

/** 403 view: rendered by settings pages when the server-side grant check fails. */
export function Forbidden() {
  return (
    <div className="mx-auto max-w-4xl">
      <EmptyState title={t("settings.forbidden.title")} description={t("settings.forbidden.body")} />
    </div>
  );
}

/** 404 view for records that do not exist in the active organization (RLS hides other tenants' rows). */
export function NotFound({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-2 py-12 text-center">
      <h1 className="text-xl font-semibold">{t("settings.notFound.title")}</h1>
      <p className="text-sm text-text-muted">{t("settings.notFound.body")}</p>
      <Link href={backHref} className={buttonVariants({ variant: "secondary" })}>
        {t("settings.notFound.back", { name: backLabel })}
      </Link>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-text-muted">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
