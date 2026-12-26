import { useEffect, useRef, useState } from "react";

/** The search box of a list: applies `?q=` 300 ms after the last keystroke and follows Back/forward. */
export function useDebouncedSearch(urlQ: string | undefined, apply: (q: string | undefined) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const applyRef = useRef(apply);
  const typed = useRef(urlQ ?? "");
  useEffect(() => {
    applyRef.current = apply;
  });
  // A pending search must not pull the user back after they left the page.
  useEffect(() => () => clearTimeout(timer.current), []);
  const [q, setQ] = useState(urlQ ?? "");
  const [seenQ, setSeenQ] = useState(urlQ);
  if (seenQ !== urlQ) {
    // Back/forward changed ?q=; skip our own debounced echo of what is already typed.
    setSeenQ(urlQ);
    if ((urlQ ?? "") !== q.trim()) setQ(urlQ ?? "");
  }
  useEffect(() => {
    // A URL change that is not our own echo cancels a pending debounce.
    if ((urlQ ?? "") !== typed.current.trim()) {
      clearTimeout(timer.current);
      typed.current = urlQ ?? "";
    }
  }, [urlQ]);

  return {
    q,
    onType(value: string) {
      setQ(value);
      typed.current = value;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => applyRef.current(value.trim() || undefined), 300);
    },
    /** Enter: apply now. */
    submit() {
      clearTimeout(timer.current);
      applyRef.current(q.trim() || undefined);
    },
    /** Empties the box; the caller changes the URL. */
    reset() {
      clearTimeout(timer.current);
      typed.current = "";
      setQ("");
    },
  };
}
