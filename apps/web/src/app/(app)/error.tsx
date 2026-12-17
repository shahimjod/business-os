"use client";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";

/** Safety net for unexpected errors (also re-exported as the root boundary, which covers layout errors). Shows no internals (Next masks server errors in production). */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-xl font-semibold">{t("errors.page.title")}</h1>
      <p className="text-sm text-text-muted">{t("errors.page.body")}</p>
      <Button onClick={reset}>{t("errors.page.retry")}</Button>
    </div>
  );
}
