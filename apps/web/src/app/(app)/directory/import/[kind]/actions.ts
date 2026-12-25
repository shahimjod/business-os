"use server";
import { t } from "@orbit/core/i18n";
import type { ImportChunkPreview, ImportChunkResult } from "@orbit/module-directory/csv";
import { importCompanies, importPeople, previewImport } from "@orbit/module-directory/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import type { RequestContext } from "@orbit/core";

// `rows: unknown` is deliberate: the input is untrusted and the service's zod schema is the gate (the casts only satisfy types).

// The only custom-field error an import can raise is a required field, and the wizard shows toasts, not field errors.
function explain<T>(r: ActionResult<T>): ActionResult<T> {
  return !r.ok && r.fieldErrors?.customFields ? { ok: false, toast: t("directory.import.requiredCustomField"), fieldErrors: r.fieldErrors } : r;
}

/**
 * The session decides where rows are written, so a chunk sent after an organization switch would land in the new one.
 * `renderedFor` is the tenant the page was rendered for: client input, only ever compared.
 */
async function importChunk<T>(renderedFor: unknown, run: (ctx: RequestContext) => Promise<T>): Promise<ActionResult<T>> {
  const ctx = await getRequestContext();
  if (renderedFor !== ctx.tenantId) return { ok: false, toast: t("directory.import.orgSwitched") };
  return explain(await runAction(() => run(ctx)));
}

export async function importCompaniesChunkAction(renderedFor: unknown, rows: unknown): Promise<ActionResult<ImportChunkResult>> {
  return importChunk(renderedFor, (ctx) => importCompanies(ctx, { rows } as Parameters<typeof importCompanies>[1]));
}

export async function importPeopleChunkAction(renderedFor: unknown, rows: unknown): Promise<ActionResult<ImportChunkResult>> {
  return importChunk(renderedFor, (ctx) => importPeople(ctx, { rows } as Parameters<typeof importPeople>[1]));
}

export async function previewCompaniesChunkAction(renderedFor: unknown, rows: unknown): Promise<ActionResult<ImportChunkPreview>> {
  return importChunk(renderedFor, (ctx) => previewImport(ctx, "companies", rows));
}

export async function previewPeopleChunkAction(renderedFor: unknown, rows: unknown): Promise<ActionResult<ImportChunkPreview>> {
  return importChunk(renderedFor, (ctx) => previewImport(ctx, "people", rows));
}
