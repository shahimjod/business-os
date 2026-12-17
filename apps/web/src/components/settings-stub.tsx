import { t, type MessageKey } from "@orbit/core/i18n";
import { EmptyState } from "@orbit/ui";

/** Placeholder until the Task 13 settings screens land; exists so navigation targets resolve. */
export function SettingsStub({ title }: { title: MessageKey }) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="text-xl font-semibold">{t(title)}</h1>
      <EmptyState title={t("settings.comingSoon")} />
    </div>
  );
}
