"use client";

import { useCallback, useMemo, useState } from "react";

export const SELECT_MAX = 100;

export const isDisabled = (selected: ReadonlySet<string>, id: string) =>
  selected.size >= SELECT_MAX && !selected.has(id);

/** Drops ids no longer loaded; returns the same set when nothing is dropped. */
export function pruneTo(selected: ReadonlySet<string>, ids: string[]): ReadonlySet<string> {
  const loaded = new Set(ids);
  const kept = [...selected].filter((id) => loaded.has(id));
  return kept.length === selected.size ? selected : new Set(kept);
}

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
  const [stored, setSelected] = useState<ReadonlySet<string>>(new Set());
  const selected = useMemo(() => pruneTo(stored, ids), [stored, ids]);
  return {
    selected,
    toggle: useCallback((id: string) => setSelected((s) => toggleIn(pruneTo(s, ids), id)), [ids]),
    toggleAll: () => setSelected((s) => toggleAllIn(pruneTo(s, ids), ids)),
    clear: useCallback(() => setSelected(new Set()), []),
    isDisabled: (id: string) => isDisabled(selected, id),
  };
}
