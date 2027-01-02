"use client";
import { useId } from "react";
import { t } from "@orbit/core/i18n";
import { Combobox, Label } from "@orbit/ui";
import type { MemberOption } from "./members";

export function OwnerSelect(props: {
  options: readonly MemberOption[];
  value: string | null;
  onChange(id: string | null): void;
  label: string;
  error?: string;
}) {
  const id = useId();
  const errorId = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{props.label}</Label>
      <Combobox
        id={id}
        aria-label={props.label}
        options={props.options.map((o) => ({ value: o.id, label: o.name }))}
        value={props.value}
        onValueChange={props.onChange}
        placeholder={t("directory.filter.owner.any")}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error ? errorId : undefined}
      />
      {props.error && <p id={errorId} className="text-sm text-danger">{props.error}</p>}
    </div>
  );
}
