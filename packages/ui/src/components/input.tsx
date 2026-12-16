import * as React from "react";
import { cn, focusRing } from "../lib/cn";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        `orbit-transition h-8 w-full rounded-(--radius-sm) border border-border-strong bg-surface-1 px-3 text-sm text-text placeholder:text-text-muted disabled:opacity-50 aria-[invalid=true]:border-danger ${focusRing}`,
        className,
      )}
      {...props}
    />
  );
}
