"use client";
import { createContext, useContext } from "react";
import type { ActionResult } from "@/lib/action-result";

/** The organization in the shell's header. `refuse` blocks the page with the "Reload page" dialog. */
export type ShownOrg = { tenantId: string; refuse(): void };

// Outside the shell no organization is shown, so the server refuses.
const Context = createContext<ShownOrg>({ tenantId: "", refuse: () => {} });

export const ShownOrgProvider = Context.Provider;
export const useShownOrg = () => useContext(Context);

/** Sends the shown organization with a server action, which refuses when another one is active (`inShownOrg`). */
export function useOrgAction<A extends unknown[], R extends ActionResult<unknown>>(action: (shownOrg: string, ...args: A) => Promise<R>) {
  const { tenantId, refuse } = useShownOrg();
  return async (...args: A): Promise<R> => {
    const r = await action(tenantId, ...args);
    if (!r.ok && r.orgSwitched) refuse();
    return r;
  };
}
