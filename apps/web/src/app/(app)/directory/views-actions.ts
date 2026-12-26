"use server";
import { companyViewQuery, personViewQuery } from "@orbit/module-directory/service";
import { createView, deleteView, renameView } from "@orbit/module-directory/views";
import { parseView } from "@/components/directory/parse-view";
import { t } from "@orbit/core/i18n";
import { runAction, done, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import { inShownOrg } from "@/lib/shown-org";
import { resolveViewModule, VIEW_MODULE } from "./view-module";

const SCHEMA = { companies: companyViewQuery, people: personViewQuery } as const;

/** Saves the list's current URL query (re-validated by the service); `columns` stays a per-browser setting, not part of a view. */
export async function saveViewAction(shownOrg: unknown, moduleArg: string, name: string, shared: boolean, query: string): Promise<ActionResult> {
  const target = resolveViewModule(moduleArg);
  if (!target) return { ok: false, toast: t("errors.invalid") };
  return inShownOrg(shownOrg, async (ctx) => {
    const parsed = parseView(SCHEMA[target], Object.fromEntries(new URLSearchParams(query))) as Record<string, unknown>;
    const view = Object.fromEntries(Object.entries(parsed).filter(([k]) => k !== "columns"));
    return done(await runAction(() => createView(ctx, { module: VIEW_MODULE[target], name, query: view, shared: shared === true })));
  });
}

export async function renameViewAction(id: string, name: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => renameView(ctx, { id, name })));
}

export async function deleteViewAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => deleteView(ctx, { id })));
}
