import { t } from "@orbit/core/i18n";

// With the seconds: after an import, name, domain, owner and day can all be the same. A named zone so that server and browser agree.
export const createdDetail = (at: string | Date, timeZone: string) =>
  t("directory.duplicates.createdAt", { date: new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium", timeZone }).format(new Date(at)) });
