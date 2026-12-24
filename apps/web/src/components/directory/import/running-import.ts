import { useSyncExternalStore } from "react";
import { t } from "@orbit/core/i18n";

// Kept outside the wizard: Next can drop a left import page while its import goes on sending rows.
let running = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export const isImportRunning = () => running > 0;

/** Call when an import starts, and the returned function when it has ended. Until then, closing the tab warns. */
export function trackImport(): () => void {
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = t("directory.import.leaveWarning");
  };
  window.addEventListener("beforeunload", warn);
  running++;
  emit();
  return () => {
    window.removeEventListener("beforeunload", warn);
    running--;
    emit();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useImportRunning = () => useSyncExternalStore(subscribe, isImportRunning, () => false);
