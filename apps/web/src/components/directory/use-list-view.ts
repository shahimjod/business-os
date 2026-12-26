import { useEffect, useRef, useState } from "react";
import { toSearchParams } from "./parse-view";

/** `seen` is the server's view, `latest` the one asked for last, `pending` the queries not yet answered. */
export type ListState<V> = { seen: V; latest: V; pending: string[]; foreign: number };

const keyOf = (view: object, defaults: object) => {
  const p = new URLSearchParams(toSearchParams(view, defaults));
  p.delete("columns");
  p.sort();
  return p.toString();
};

export const initialView = <V,>(view: V): ListState<V> => ({ seen: view, latest: view, pending: [], foreign: 0 });

export const request = <V extends object>(s: ListState<V>, next: V, defaults: object): ListState<V> => ({
  ...s,
  latest: next,
  pending: [...s.pending, keyOf(next, defaults)],
});

/** `foreign` counts server views nobody here asked for (Back, a link, a saved view). */
export function receive<V extends object>(s: ListState<V>, view: V, defaults: object): ListState<V> {
  const key = keyOf(view, defaults);
  const at = s.pending.indexOf(key);
  if (at < 0 && key !== keyOf(s.seen, defaults)) return { seen: view, latest: view, pending: [], foreign: s.foreign + 1 };
  const pending = at < 0 ? s.pending : s.pending.slice(at + 1);
  return { ...s, seen: view, pending, latest: pending.length ? s.latest : view };
}

/**
 * A list's URL view and search box. Every change builds on `latest`, so one made before the server answered the
 * previous one keeps it. The search applies 300 ms after the last keystroke, with `replace`.
 */
export function useListView<V extends { q?: string | undefined }>(served: V, defaults: object, navigate: (query: string, replace: boolean) => void) {
  const [state, setState] = useState(() => initialView(served));
  if (state.seen !== served) setState(receive(state, served, defaults));
  const { latest, foreign } = state;

  const go = (next: V, replace = false) => {
    if (keyOf(next, defaults) === keyOf(latest, defaults)) return;
    setState((s) => request(s, next, defaults));
    navigate(toSearchParams(next, defaults), replace);
  };

  const [q, setQ] = useState(served.q ?? "");
  const [seenForeign, setSeenForeign] = useState(foreign);
  if (seenForeign !== foreign) {
    setSeenForeign(foreign);
    setQ(latest.q ?? "");
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const apply = useRef<(value: string) => void>(() => {});
  useEffect(() => {
    apply.current = (value) => go({ ...latest, q: value.trim() || undefined }, true);
  });
  // A view chosen elsewhere, or leaving the page, cancels a pending search.
  useEffect(() => () => clearTimeout(timer.current), [foreign]);

  return {
    latest,
    go,
    search: {
      q,
      onType(value: string) {
        setQ(value);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => apply.current(value), 300);
      },
      /** Enter: apply now. */
      submit() {
        clearTimeout(timer.current);
        apply.current(q);
      },
      /** Empties the box; the caller changes the view. */
      reset() {
        clearTimeout(timer.current);
        setQ("");
      },
    },
  };
}
