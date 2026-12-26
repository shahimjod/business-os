import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { toSearchParams } from "./parse-view";

/**
 * A list's URL view and search box. `view` is the server's view, or the one asked for while that navigation is
 * pending: a change made before the answer builds on it, and a navigation the router drops (another page, Back, a
 * link) falls back to the server's view by itself. The search applies 300 ms after the last keystroke, with `replace`.
 */
export function useListView<V extends { q?: string | undefined }>(served: V, defaults: object, navigate: (query: string, replace: boolean) => void) {
  const [view, setView] = useOptimistic(served);
  const [pending, startNavigation] = useTransition();
  const pushed = useRef(false);

  const go = (next: V, replace = false) => {
    const query = toSearchParams(next, defaults);
    if (query === toSearchParams(view, defaults)) return;
    // The router drops a push still loading: replacing then would overwrite the entry of the view before it.
    const push = !replace || (pending && pushed.current);
    pushed.current = push;
    startNavigation(() => {
      setView(next);
      navigate(query, !push);
    });
  };

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const typed = useRef(view.q ?? "");
  const [q, setQ] = useState(view.q ?? "");
  const [seenQ, setSeenQ] = useState(view.q);
  if (seenQ !== view.q) {
    // Back, a saved view or a dropped search changed ?q=; our own request is already what is typed.
    setSeenQ(view.q);
    if ((view.q ?? "") !== q.trim()) setQ(view.q ?? "");
  }
  const apply = useRef<(value: string) => void>(() => {});
  useEffect(() => {
    apply.current = (value) => go({ ...view, q: value.trim() || undefined }, true);
  });
  useEffect(() => {
    // Such a change also cancels a pending debounce.
    if ((view.q ?? "") !== typed.current.trim()) {
      clearTimeout(timer.current);
      typed.current = view.q ?? "";
    }
  }, [view.q]);
  // A pending search must not pull the user back after they left the page.
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    view,
    go,
    search: {
      q,
      onType(value: string) {
        setQ(value);
        typed.current = value;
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
        typed.current = "";
        setQ("");
      },
    },
  };
}
