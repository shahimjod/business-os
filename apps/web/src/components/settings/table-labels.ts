import { t } from "@orbit/core/i18n";
import type { DataTableLabels } from "@orbit/ui";

export const tableLabels: DataTableLabels = {
  previous: t("table.previous"),
  next: t("table.next"),
  range: (from, to, total) => t("table.range", { from, to, total }),
  outOfRangeTitle: t("table.outOfRange"),
  lastPage: t("table.lastPage"),
};
