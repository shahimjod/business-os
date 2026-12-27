"use client";
import { useState } from "react";
import { t } from "@orbit/core/i18n";
import { Button } from "@orbit/ui";
import { canFilter, CustomFilters } from "@/components/custom-fields/custom-filters";
import type { CustomFields } from "@/components/custom-fields/values";

/** The board's custom field filters; they live in ?cf= like the list's. */
export function BoardFilters({ fields, value, onChange }: { fields: CustomFields; value: string[] | undefined; onChange(next: string[] | undefined): void }) {
  // Clear remounts the inputs: a refused or unapplied text is not part of the view.
  const [cleared, setCleared] = useState(0);
  if (!fields.defs.some(canFilter)) return null;
  return (
    <fieldset className="flex flex-wrap items-start gap-4 [&>*]:w-56">
      <legend className="sr-only">{t("module.filters")}</legend>
      <CustomFilters key={cleared} fields={fields} value={value ?? []} onChange={onChange} />
      {value?.length ? (
        <Button
          variant="ghost"
          className="self-end"
          onClick={() => {
            setCleared((n) => n + 1);
            onChange(undefined);
          }}
        >
          {t("crm.deals.clearFilters")}
        </Button>
      ) : null}
    </fieldset>
  );
}
