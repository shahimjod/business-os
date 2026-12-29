"use client";
import { createContext, createElement, useContext, type ReactNode } from "react";
import { t } from "@orbit/core/i18n";
import type { ActionResult } from "@/lib/action-result";

/** The organization in the shell's header. `refuse` blocks the page with the "Reload page" dialog. */
// `outdated`: the page holds another organization's values, but the active one did not change.
export type ShownOrg = { tenantId: string; outdated?: boolean; refuse(outdated?: boolean): void };

// Outside the shell no organization is shown, so the server refuses.
const Context = createContext<ShownOrg>({ tenantId: "", refuse: () => {} });

export const ShownOrgProvider = Context.Provider;
export const useShownOrg = () => useContext(Context);

/**
 * For a page whose writes name no record of its organization (some settings): `tenantId` is the one it was built for.
 * Under another header every write below sends none, so the server refuses. The key drops what was held from the old values.
 */
export function BuiltFor({ tenantId, children }: { tenantId: string; children?: ReactNode }) {
  const shown = useShownOrg();
  const value = shown.tenantId === tenantId ? shown : { ...shown, tenantId: "", outdated: true };
  return createElement(ShownOrgProvider, { key: tenantId, value }, children);
}

/** Sends the shown organization with a server action, which refuses when another one is active (`inShownOrg`). */
export function useOrgAction<A extends unknown[], R extends ActionResult<unknown>>(action: (shownOrg: string, ...args: A) => Promise<R>) {
  const { tenantId, outdated, refuse } = useShownOrg();
  return async (...args: A): Promise<R> => {
    const r = await action(tenantId, ...args);
    if (r.ok || !r.orgSwitched) return r;
    refuse(outdated);
    return outdated ? { ...r, toast: t("errors.pageOutdated") } : r;
  };
}
