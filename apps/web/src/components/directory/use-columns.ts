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
export function useColumns(module: "companies" | "people" | "deals", optional: readonly string[], defaults: readonly string[]) {
  const key = `orbit.columns.${module}`;
  const [visible, setVisible] = useState<Set<string>>(() => new Set(defaults));
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      // storage blocked: defaults
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    setVisible(readColumns(raw, optional, defaults));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optional/defaults are static per module
  }, [key]);
  const toggle = useCallback(
    (col: string) => {
      const next = new Set(visible);
      if (!next.delete(col)) next.add(col);
      setVisible(next);
      try {
        window.localStorage.setItem(key, JSON.stringify([...next]));
      } catch {
        // storage blocked: choice lasts for this page view only
      }
    },
    [key, visible],
  );
  return { visible, toggle };
}
