"use client";
import { useId } from "react";
import { focusRing } from "@orbit/ui";

/** Native checkbox with its label (the design system has no checkbox component yet). */
export function CheckField({ label, checked, onChange, disabled, error }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; error?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-2 text-sm">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange(e.target.checked)}
          className={`size-4 accent-(--accent) ${focusRing}`}
        />
        {label}
      </label>
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
