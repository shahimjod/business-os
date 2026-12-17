import { t } from "@orbit/core/i18n";

/** 403 view: guardPage() calls forbidden() when the server-side grant check fails. */
export default function SettingsForbidden() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-2 py-12 text-center">
      <h1 className="text-xl font-semibold">{t("settings.forbidden.title")}</h1>
      <p className="text-sm text-text-muted">{t("settings.forbidden.body")}</p>
    </div>
  );
}
