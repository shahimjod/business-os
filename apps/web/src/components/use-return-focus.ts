"use client";
import { useRef } from "react";

/**
 * Focus return for dialogs/sheets opened from state (Radix only restores focus to a DialogTrigger).
 * Call `remember()` when opening; pass `onCloseAutoFocus` to the content.
 * `fallback` takes the focus when the opener has left the page meanwhile.
 */
export function useReturnFocus(fallback?: () => HTMLElement | null) {
  const ref = useRef<HTMLElement | null>(null);
  return {
    remember: () => {
      ref.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (e: Event) => {
      const el = ref.current?.isConnected ? ref.current : fallback?.();
      ref.current = null;
      if (el) {
        e.preventDefault();
        el.focus();
      }
    },
  };
}
