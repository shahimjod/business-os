"use server";
import { t } from "@orbit/core/i18n";
import type { ImportChunkResult } from "@orbit/module-directory/csv";
import { importCompanies, importPeople } from "@orbit/module-directory/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

// `rows: unknown` is deliberate: the input is untrusted and the service's zod schema is the gate (the casts only satisfy types).

// The only custom-field error an import can raise is a required field, and the wizard shows toasts, not field errors.
function explain<T>(r: ActionResult<T>): ActionResult<T> {
  return !r.ok && r.fieldErrors?.customFields ? { ok: false, toast: t("directory.import.requiredCustomField") } : r;
}

export async function importCompaniesChunkAction(rows: unknown): Promise<ActionResult<ImportChunkResult>> {
  const ctx = await getRequestContext();
  return explain(await runAction(() => importCompanies(ctx, { rows } as Parameters<typeof importCompanies>[1])));
}

export async function importPeopleChunkAction(rows: unknown): Promise<ActionResult<ImportChunkResult>> {
  const ctx = await getRequestContext();
  return explain(await runAction(() => importPeople(ctx, { rows } as Parameters<typeof importPeople>[1])));
}
