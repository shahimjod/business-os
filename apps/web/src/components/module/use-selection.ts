"use client";

import { useCallback, useState } from "react";

export const SELECT_MAX = 100;

export const isDisabled = (selected: ReadonlySet<string>, id: string) =>
  selected.size >= SELECT_MAX && !selected.has(id);

export function toggleIn(selected: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (selected.has(id)) {
    const next = new Set(selected);
    next.delete(id);
    return next;
  }
  if (isDisabled(selected, id)) return selected;
  return new Set(selected).add(id);
}

/** Selects the first SELECT_MAX loaded ids; clears when they are all already selected. */
export function toggleAllIn(selected: ReadonlySet<string>, ids: string[]): ReadonlySet<string> {
  const pick = ids.slice(0, SELECT_MAX);
  return pick.length === 0 || pick.every((id) => selected.has(id)) ? new Set() : new Set(pick);
}

export function useSelection(ids: string[]) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  return {
    selected,
    toggle: useCallback((id: string) => setSelected((s) => toggleIn(s, id)), []),
    toggleAll: () => setSelected((s) => toggleAllIn(s, ids)),
    clear: useCallback(() => setSelected(new Set()), []),
    isDisabled: (id: string) => isDisabled(selected, id),
  };
}
