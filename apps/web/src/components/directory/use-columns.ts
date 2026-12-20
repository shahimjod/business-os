"use client";
import { useCallback, useEffect, useState } from "react";

/** Stored JSON array to a column set: unknown keys dropped; defaults when missing or malformed. */
export function readColumns(raw: string | null, optional: readonly string[], defaults: readonly string[]): Set<string> {
  try {
    const v: unknown = raw === null ? null : JSON.parse(raw);
    if (Array.isArray(v)) return new Set(v.filter((k): k is string => typeof k === "string" && optional.includes(k)));
  } catch {
    // fall through to defaults
  }
  return new Set(defaults);
}

/** Visible optional columns, remembered per module in localStorage. Defaults until mounted (SSR-safe). */
export function useColumns(module: "companies" | "people", optional: readonly string[], defaults: readonly string[]) {
  const key = `orbit.columns.${module}`;
  const [visible, setVisible] = useState<Set<string>>(() => new Set(defaults));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    setVisible(readColumns(window.localStorage.getItem(key), optional, defaults));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optional/defaults are static per module
  }, [key]);
  const toggle = useCallback(
    (col: string) => {
      setVisible((prev) => {
        const next = new Set(prev);
        if (!next.delete(col)) next.add(col);
        window.localStorage.setItem(key, JSON.stringify([...next]));
        return next;
      });
    },
    [key],
  );
  return { visible, toggle };
}
