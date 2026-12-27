"use server";
import { t } from "@orbit/core/i18n";
import type { ImportResponse } from "@/components/directory/import/import-state";
import { IMPORT_LIMITS, type ImportChunkPreview } from "@orbit/module-directory/csv";
import { importCompanies, importPeople, previewImport } from "@orbit/module-directory/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";
import { UsageBusyError, UsageLimitError, type RequestContext } from "@orbit/core";

// `rows: unknown` is deliberate: the input is untrusted and the service's zod schema is the gate (the casts only satisfy types).

// The only custom-field error an import can raise is a required field, and the wizard shows toasts, not field errors.
function explain<T>(r: ActionResult<T>): ActionResult<T> {
  return !r.ok && r.fieldErrors?.customFields ? { ok: false, toast: t("directory.import.requiredCustomField"), fieldErrors: r.fieldErrors } : r;
}

async function importChunk<T>(shownOrg: unknown, run: (ctx: RequestContext) => Promise<T>): Promise<ImportResponse<T>> {
  try {
    const r = await inShownOrg(shownOrg, async (ctx) => explain(await runAction(() => run(ctx))));
    // Earlier chunks may be saved, so the general "Nothing was saved" would be wrong here.
    return !r.ok && r.orgSwitched ? { ...r, toast: t("directory.import.orgSwitched") } : r;
  } catch (e) {
    if (e instanceof UsageBusyError) return { ok: false, busy: true, toast: t("directory.import.busy") };
    if (e instanceof UsageLimitError) {
      return { ok: false, toast: t("directory.import.limitReached", { count: Math.ceil(e.retryAfterSeconds / 60), limit: new Intl.NumberFormat("en").format(IMPORT_LIMITS.rowsPerHour) }) };
    }
    throw e;
  }
}

export async function importCompaniesChunkAction(shownOrg: unknown, rows: unknown): Promise<ImportResponse> {
  return importChunk(shownOrg, (ctx) => importCompanies(ctx, { rows } as Parameters<typeof importCompanies>[1]));
}

export async function importPeopleChunkAction(shownOrg: unknown, rows: unknown): Promise<ImportResponse> {
  return importChunk(shownOrg, (ctx) => importPeople(ctx, { rows } as Parameters<typeof importPeople>[1]));
}

export async function previewCompaniesChunkAction(shownOrg: unknown, rows: unknown): Promise<ActionResult<ImportChunkPreview>> {
  return importChunk(shownOrg, (ctx) => previewImport(ctx, "companies", rows));
}

export async function previewPeopleChunkAction(shownOrg: unknown, rows: unknown): Promise<ActionResult<ImportChunkPreview>> {
  return importChunk(shownOrg, (ctx) => previewImport(ctx, "people", rows));
}
