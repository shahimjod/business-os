import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

/** Shared visible focus ring (uses --focus-ring). */
export const focusRing =
  "outline-hidden focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** Keyboard-highlighted menu/list item: tint plus a --focus-ring bar (>= 3:1, not shade alone). */
export const highlightItem =
  "data-[highlighted]:bg-surface-2 data-[highlighted]:shadow-[inset_3px_0_0_var(--focus-ring)]";
