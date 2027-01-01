"use client";
import { useMemo, useSyncExternalStore } from "react";
import { parseChoices, type Choices } from "./home-data";

const KEY = "orbit-home-view";
const listeners = new Set<() => void>();
let memory: string | null = null; // used when the browser refuses storage

const read = () => {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

/** The View menu choices of this browser; the server and the first paint use the defaults. */
export function useChoices(): [Choices, (change: Partial<Choices>) => void] {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const choices = useMemo(() => parseChoices(raw), [raw]);
  const change = (next: Partial<Choices>) => {
    memory = JSON.stringify({ ...choices, ...next });
    try {
      localStorage.setItem(KEY, memory);
    } catch {
      // private mode or full storage: the choice lasts until the page is left
    }
    listeners.forEach((l) => l());
  };
  return [choices, change];
}
