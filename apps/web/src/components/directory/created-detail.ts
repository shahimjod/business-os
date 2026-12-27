import { t } from "@orbit/core/i18n";

// With the time: after an import, name, domain, owner and day can all be the same. UTC so that server and browser agree.
const FORMAT = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

export const createdDetail = (at: string | Date) => t("directory.duplicates.created", { date: FORMAT.format(new Date(at)) });
