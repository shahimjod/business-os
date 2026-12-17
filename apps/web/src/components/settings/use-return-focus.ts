"use client";
import { useRef } from "react";

/**
 * Focus return for dialogs/sheets opened from state (Radix only restores focus to a DialogTrigger).
 * Call `remember()` when opening; pass `onCloseAutoFocus` to the content.
 */
export function useReturnFocus() {
  const ref = useRef<HTMLElement | null>(null);
  return {
    remember: () => {
      ref.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (e: Event) => {
      const el = ref.current;
      ref.current = null;
      if (el?.isConnected) {
        e.preventDefault();
        el.focus();
      }
    },
  };
}
