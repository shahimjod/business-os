"use client";
import { t } from "@orbit/core/i18n";
import { Combobox } from "@orbit/ui";

export type MemberOption = { id: string; name: string };

export function OwnerSelect(props: {
  options: readonly MemberOption[];
  value: string | null;
  onChange(id: string | null): void;
  label: string;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Combobox
        aria-label={props.label}
        options={props.options.map((o) => ({ value: o.id, label: o.name }))}
        value={props.value}
        onValueChange={props.onChange}
        placeholder={t("directory.filter.owner.any")}
        aria-invalid={props.error ? true : undefined}
      />
      {props.error && <p className="text-sm text-danger">{props.error}</p>}
    </div>
  );
}
