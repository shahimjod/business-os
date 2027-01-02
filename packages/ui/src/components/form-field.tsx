import * as React from "react";
import { Label } from "./label";
import { cn } from "../lib/cn";

export type FieldControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: true; "aria-required"?: true };

export type FormFieldProps = {
  label: string;
  hint?: string;
  error?: string;
  /** Marks the label with a star and the control with aria-required. */
  required?: boolean;
  className?: string;
  /** Render the control with the wiring props spread onto it. */
  children: (props: FieldControlProps) => React.ReactNode;
};

export function FormField({ label, hint, error, required, className, children }: FormFieldProps) {
  const id = React.useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Label htmlFor={id}>
        {label}
        {required && <span aria-hidden> *</span>}
      </Label>
      {children({ id, "aria-describedby": describedBy, ...(error ? { "aria-invalid": true as const } : {}), ...(required ? { "aria-required": true as const } : {}) })}
      {hint && <p id={hintId} className="text-xs text-text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
