// Relative imports only: the integration test loads this file and vitest has no "@/" alias.
import { can, ForbiddenError, NotFoundError, type RequestContext } from "@orbit/core";
import { t, type MessageKey } from "@orbit/core/i18n";
import {
  COMPANY_EXPORT_HEADER_KEYS, companyCsvRow, IMPORT_LIMITS, PERSON_EXPORT_HEADER_KEYS, personCsvRow, toCsv,
} from "@orbit/module-directory/csv";
import {
  companyViewQuery, getCompany, listCompanies, listPeople, personViewQuery, recordCompanyExport, recordPersonExport,
} from "@orbit/module-directory/service";
import { parseView } from "../components/directory/parse-view";
import { loadMemberOptions } from "./directory";
import { getRequestContext } from "./request-context";

/** The query string as the list page sees it (first value wins); null for a NUL byte, which Postgres rejects. */
function searchRecord(request: Request): Record<string, string> | null {
  const entries = [...new URL(request.url).searchParams];
  if (entries.some(([, v]) => v.includes("\0"))) return null;
  return Object.fromEntries(entries.reverse());
}

/** Every page of a list query, up to the export cap. */
async function allRows<T>(list: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>) {
  const rows: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await list(cursor);
    rows.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && rows.length < IMPORT_LIMITS.maxExportRows);
  return { rows: rows.slice(0, IMPORT_LIMITS.maxExportRows), truncated: !!cursor || rows.length > IMPORT_LIMITS.maxExportRows };
}

/** Owner id to name, as on the list; unknown owners export as an empty cell. */
async function ownerNames(ctx: RequestContext) {
  const names = new Map((await loadMemberOptions(ctx)).map((m) => [m.id, m.name]));
  return (ownerId: string | null) => (ownerId && names.get(ownerId)) || null;
}

function csvResponse(name: string, headerKeys: readonly MessageKey[], rows: (string | null)[][], truncated: boolean) {
  return new Response("\uFEFF" + toCsv(headerKeys.map((k) => t(k)), rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
      ...(truncated && { "X-Orbit-Export-Truncated": "1" }),
    },
  });
}

export async function exportCompanies(request: Request): Promise<Response> {
  const ctx = await getRequestContext();
  if (!can(ctx.grants, "directory.company.read")) return new Response(null, { status: 403 });
  const params = searchRecord(request);
  if (!params) return new Response(null, { status: 400 });
  const view = parseView(companyViewQuery, params);
  const { rows, truncated } = await allRows((cursor) => listCompanies(ctx, { ...view, limit: 100, cursor }));
  const owner = await ownerNames(ctx);
  // Audit before the file leaves: if the write fails, the request fails.
  await recordCompanyExport(ctx, { count: rows.length, view });
  return csvResponse("companies", COMPANY_EXPORT_HEADER_KEYS, rows.map((c) => companyCsvRow({ ...c, ownerName: owner(c.ownerId) })), truncated);
}

export async function exportPeople(request: Request): Promise<Response> {
  const ctx = await getRequestContext();
  if (!can(ctx.grants, "directory.person.read")) return new Response(null, { status: 403 });
  const params = searchRecord(request);
  if (!params) return new Response(null, { status: 400 });
  const parsed = parseView(personViewQuery, params);
  // As the people page: an unknown or unreadable company is no filter.
  const known = parsed.company && (await getCompany(ctx, { id: parsed.company }).then(
    () => true,
    (e: unknown) => {
      if (e instanceof NotFoundError || e instanceof ForbiddenError) return false;
      throw e;
    },
  ));
  const view = known ? parsed : { ...parsed, company: undefined };
  const { rows, truncated } = await allRows((cursor) => listPeople(ctx, { ...view, limit: 100, cursor }));
  const owner = await ownerNames(ctx);
  await recordPersonExport(ctx, { count: rows.length, view });
  return csvResponse("people", PERSON_EXPORT_HEADER_KEYS, rows.map((p) => personCsvRow({ ...p, ownerName: owner(p.ownerId) })), truncated);
}
