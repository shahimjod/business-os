"use client";
import { useEffect, useRef, useState } from "react";
import type { SearchHit } from "@orbit/module-crm/search";
import { searchRecordsAction } from "./record-search-action";

export type RecordSearchState = { hits: SearchHit[]; loading: boolean };

/** Debounced search where only the latest request may publish (typing fast returns responses out of order). */
export function createRecordSearch(onState: (s: RecordSearchState) => void, delayMs = 200) {
  let latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    set(query: string) {
      clearTimeout(timer);
      const id = ++latest;
      const q = query.trim();
      if (q.length < 2) return onState({ hits: [], loading: false });
      onState({ hits: [], loading: true });
      timer = setTimeout(() => {
        searchRecordsAction(q).then(
          (hits) => id === latest && onState({ hits, loading: false }),
          () => id === latest && onState({ hits: [], loading: false }),
        );
      }, delayMs);
    },
    dispose() {
      latest++;
      clearTimeout(timer);
    },
  };
}

export function useRecordSearch(query: string): RecordSearchState {
  const [state, setState] = useState<RecordSearchState>({ hits: [], loading: false });
  const search = useRef<ReturnType<typeof createRecordSearch> | null>(null);
  useEffect(() => {
    search.current = createRecordSearch(setState);
    return () => search.current?.dispose();
  }, []);
  useEffect(() => search.current?.set(query), [query]);
  return state;
}
