// Relative imports only: the integration test loads this file and vitest has no "@/" alias.
import { can, ForbiddenError, NotFoundError, UsageLimitError, type RequestContext } from "@orbit/core";
import { customFieldFilters, listFieldDefinitions, type FieldObjectType } from "@orbit/core/custom-fields";
import { t, type MessageKey } from "@orbit/core/i18n";
import {
  COMPANY_EXPORT_HEADER_KEYS, companyCsvRow, IMPORT_LIMITS, PERSON_EXPORT_HEADER_KEYS, personCsvRow, toCsv,
} from "@orbit/module-directory/csv";
import {
  companyViewQuery, getCompany, listCompanies, listPeople, personViewQuery, recordCompanyExport, recordPersonExport, consumeExport,
} from "@orbit/module-directory/service";
import { parseView } from "../components/directory/parse-view";
import { loadMemberOptions } from "./directory";
import { inShownOrg } from "./shown-org";

/** The query string as the list page sees it (first value wins); null for a NUL byte, which Postgres rejects. */
function searchRecord(request: Request): Record<string, string> | null {
  const entries = [...new URL(request.url).searchParams];
  if (entries.some(([, v]) => v.includes("\0"))) return null;
  return Object.fromEntries(entries.reverse());
}

/** Owner id to name, as on the list; unknown owners export as an empty cell. */
export async function ownerNames(ctx: RequestContext) {
  const names = new Map((await loadMemberOptions(ctx)).map((m) => [m.id, m.name]));
  return (ownerId: string | null) => (ownerId && names.get(ownerId)) || null;
}

/** As the list page: only the custom field filters the list applies are kept, so the audit entry names no other. */
export async function usableFilters(ctx: RequestContext, objectType: FieldObjectType, cf: string[] | undefined) {
  if (!cf) return undefined;
  const kept = customFieldFilters(await listFieldDefinitions(ctx, { objectType }), cf).map((f) => f.entry);
  return kept.length ? kept : undefined;
}

/**
 * Every page of a list query as CSV rows, up to the export cap, so full records are not kept.
 * null once the client has gone: a partial file must be neither sent nor audited.
 */
export async function allRows<T>(
  signal: AbortSignal,
  list: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>,
  toRow: (item: T) => (string | null)[],
) {
  const rows: (string | null)[][] = [];
  let cursor: string | undefined;
  do {
    if (signal.aborted) return null;
    const page = await list(cursor);
    rows.push(...page.items.map(toRow));
    cursor = page.nextCursor ?? undefined;
  } while (cursor && rows.length < IMPORT_LIMITS.maxExportRows);
  if (signal.aborted) return null;
  return { rows: rows.slice(0, IMPORT_LIMITS.maxExportRows), truncated: !!cursor || rows.length > IMPORT_LIMITS.maxExportRows };
}

/** 499 "client closed request": nobody is left to read it. */
export const aborted = () => new Response(null, { status: 499 });

/** The page shows another organization than the active one: its button then offers to reload. */
const orgSwitched = () => new Response(null, { status: 403, headers: { "X-Orbit-Org-Switched": "1" } });

/** The caller and query of a request that may export, or the response that ends it. `count` uses up one export of the hour. */
export async function admit(request: Request, permission: string, count: (ctx: RequestContext) => Promise<void>) {
  // Another site must not be able to start a download (and its audit entry). Older clients send no header.
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  // A redirect to the login page would be saved as the .csv file.
  // Only a missing session is 401 (the button then opens the login page); any other redirect: removed from the shown organization.
  const found = await inShownOrg(new URL(request.url).searchParams.get("org"), async (ctx) => ({ ok: true as const, ctx })).catch((e: unknown) => {
    const digest = String((e as { digest?: unknown }).digest);
    if (digest.startsWith("NEXT_REDIRECT")) return digest.includes(";/login;") ? new Response(null, { status: 401 }) : orgSwitched();
    throw e;
  });
  if (found instanceof Response) return found;
  if (!found.ok) return orgSwitched();
  const { ctx } = found;
  if (!can(ctx.grants, permission)) return new Response(null, { status: 403 });
  // Next answers HEAD by running GET: no file is delivered, so nothing is exported or audited.
  if (request.method === "HEAD") return new Response(null);
  const params = searchRecord(request);
  if (!params) return new Response(null, { status: 400 });
  // Counted last: a request that ends above delivers nothing and costs nothing.
  try {
    await count(ctx);
  } catch (e) {
    if (!(e instanceof UsageLimitError)) throw e;
    return new Response(null, { status: 429, headers: { "Retry-After": String(e.retryAfterSeconds) } });
  }
  return { ctx, params };
}

export function csvResponse(name: string, headerKeys: readonly MessageKey[], rows: (string | null)[][], truncated: boolean) {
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
  const admitted = await admit(request, "directory.company.read", (ctx) => consumeExport(ctx, "companies"));
  if (admitted instanceof Response) return admitted;
  const { ctx, params } = admitted;
  const parsed = parseView(companyViewQuery, params);
  const view = { ...parsed, cf: await usableFilters(ctx, "company", parsed.cf) };
  const owner = await ownerNames(ctx);
  const result = await allRows(
    request.signal,
    (cursor) => listCompanies(ctx, { ...view, limit: 100, cursor }),
    (c) => companyCsvRow({ ...c, ownerName: owner(c.ownerId) }),
  );
  if (!result) return aborted();
  const { rows, truncated } = result;
  // Audit before the file leaves: if the write fails, the request fails.
  await recordCompanyExport(ctx, { count: rows.length, view });
  return csvResponse("companies", COMPANY_EXPORT_HEADER_KEYS, rows, truncated);
}

export async function exportPeople(request: Request): Promise<Response> {
  const admitted = await admit(request, "directory.person.read", (ctx) => consumeExport(ctx, "people"));
  if (admitted instanceof Response) return admitted;
  const { ctx, params } = admitted;
  const parsed = parseView(personViewQuery, params);
  // As the people page: an unknown or unreadable company is no filter.
  const known = parsed.company && (await getCompany(ctx, { id: parsed.company }).then(
    () => true,
    (e: unknown) => {
      if (e instanceof NotFoundError || e instanceof ForbiddenError) return false;
      throw e;
    },
  ));
  const view = { ...parsed, company: known ? parsed.company : undefined, cf: await usableFilters(ctx, "person", parsed.cf) };
  const owner = await ownerNames(ctx);
  const result = await allRows(
    request.signal,
    (cursor) => listPeople(ctx, { ...view, limit: 100, cursor }),
    (p) => personCsvRow({ ...p, ownerName: owner(p.ownerId) }),
  );
  if (!result) return aborted();
  const { rows, truncated } = result;
  await recordPersonExport(ctx, { count: rows.length, view });
  return csvResponse("people", PERSON_EXPORT_HEADER_KEYS, rows, truncated);
}
