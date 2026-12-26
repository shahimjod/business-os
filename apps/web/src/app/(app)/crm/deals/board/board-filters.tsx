"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { CustomFilters } from "@/components/custom-fields/custom-filters";
import type { CustomFields } from "@/components/custom-fields/values";
import { useListView } from "@/components/directory/use-list-view";

type View = { q?: string | undefined; pipeline?: string | undefined; cf?: string[] | undefined };

/** The board's custom field filters; they live in ?cf= like the list's. */
export function BoardFilters({ fields, pipeline, cf }: { fields: CustomFields; pipeline: string | undefined; cf: string[] | undefined }) {
  const router = useRouter();
  const { view, go } = useListView<View>({ pipeline, cf }, {}, (query) => router.push(query ? `/crm/deals/board?${query}` : "/crm/deals/board"));
  // Clear remounts the inputs: a refused or unapplied text is not part of the view.
  const [cleared, setCleared] = useState(0);
  if (!fields.defs.length) return null;
  return (
    <fieldset className="flex flex-wrap items-start gap-4 [&>*]:w-56">
      <legend className="sr-only">{t("module.filters")}</legend>
      <CustomFilters key={cleared} fields={fields} value={view.cf ?? []} onChange={(next) => go({ ...view, cf: next })} />
      {view.cf?.length ? (
        <Button
          variant="ghost"
          className="self-end"
          onClick={() => {
            setCleared((n) => n + 1);
            go({ ...view, cf: undefined });
          }}
        >
          {t("crm.deals.clearFilters")}
        </Button>
      ) : null}
    </fieldset>
  );
}
