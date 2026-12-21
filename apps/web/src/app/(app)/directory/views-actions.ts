"use server";
import { companyViewQuery, personViewQuery } from "@orbit/module-directory/service";
import { createView, deleteView, renameView } from "@orbit/module-directory/views";
import { parseView } from "@/components/directory/parse-view";
import { runAction, done, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

type Module = "companies" | "people";
const MODULE = { companies: "directory.company", people: "directory.person" } as const;
const SCHEMA = { companies: companyViewQuery, people: personViewQuery } as const;

/** Saves the list's current URL query (re-validated by the service); `columns` stays a per-browser setting, not part of a view. */
export async function saveViewAction(module: Module, name: string, shared: boolean, query: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  const parsed = parseView(SCHEMA[module], Object.fromEntries(new URLSearchParams(query))) as Record<string, unknown>;
  const view = Object.fromEntries(Object.entries(parsed).filter(([k]) => k !== "columns"));
  return done(await runAction(() => createView(ctx, { module: MODULE[module], name, query: view, shared })));
}

export async function renameViewAction(id: string, name: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => renameView(ctx, { id, name })));
}

export async function deleteViewAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => deleteView(ctx, { id })));
}
