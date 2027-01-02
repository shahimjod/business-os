// Relative imports only: the integration test loads this file and vitest has no "@/" alias.
// The same guards and response as lib/directory-export.ts, whose helpers are not exported: change both together.
import { can, ForbiddenError, NotFoundError, UsageLimitError } from "@orbit/core";
import { customFieldFilters, listFieldDefinitions } from "@orbit/core/custom-fields";
import { t, type MessageKey } from "@orbit/core/i18n";
import { countDealExport, dealViewQuery, listDeals, recordDealExport } from "@orbit/module-crm/service";
import { IMPORT_LIMITS, toCsv } from "@orbit/module-directory/csv";
import { getCompany } from "@orbit/module-directory/service";
import { parseView } from "../../../../../components/directory/parse-view";
import { fromMinor } from "../../../../../components/money";
import { loadMemberOptions } from "../../../../../lib/directory";
import { inShownOrg } from "../../../../../lib/shown-org";

const HEADER: readonly MessageKey[] = [
  "crm.deal.field.name", "crm.deal.field.amount", "crm.deal.field.currency", "crm.deal.field.stage", "crm.deal.field.status",
  "crm.deal.field.company", "crm.deal.field.person", "crm.deal.field.owner", "crm.deal.field.expectedCloseDate", "crm.deal.field.created",
];

const empty = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers });
/** The page shows another organization than the active one: its button then offers to reload. */
const orgSwitched = () => empty(403, { "X-Orbit-Org-Switched": "1" });

export async function exportDeals(request: Request): Promise<Response> {
  // Another site must not be able to start a download (and its audit entry). Older clients send no header.
  if (request.headers.get("sec-fetch-site") === "cross-site") return empty(403);
  const query = new URL(request.url).searchParams;
  // Only a missing session is 401 (the button then opens the login page); any other redirect: removed from the shown organization.
  const found = await inShownOrg(query.get("org"), async (ctx) => ({ ok: true as const, ctx })).catch((e: unknown) => {
    const digest = String((e as { digest?: unknown }).digest);
    if (digest.startsWith("NEXT_REDIRECT")) return digest.includes(";/login;") ? empty(401) : orgSwitched();
    throw e;
  });
  if (found instanceof Response) return found;
  if (!found.ok) return orgSwitched();
  const { ctx } = found;
  if (!can(ctx.grants, "crm.deal.read")) return empty(403);
  // Next answers HEAD by running GET: no file is delivered, so nothing is exported or audited.
  if (request.method === "HEAD") return empty(200);
  const entries = [...query];
  if (entries.some(([, v]) => v.includes("\0"))) return empty(400); // Postgres rejects a NUL byte
  // Counted last: a request that ends above delivers nothing and costs nothing.
  try {
    await countDealExport(ctx, {});
  } catch (e) {
    if (!(e instanceof UsageLimitError)) throw e;
    return empty(429, { "Retry-After": String(e.retryAfterSeconds) });
  }

  // As the list page: the first value of a repeated key wins, unusable custom field filters and an unreadable company are no filter.
  const parsed = parseView(dealViewQuery, Object.fromEntries(entries.reverse()));
  const cf = parsed.cf && customFieldFilters(await listFieldDefinitions(ctx, { objectType: "deal" }), parsed.cf).map((f) => f.entry);
  const company = parsed.company && (await getCompany(ctx, { id: parsed.company }).then(
    (c) => c.id,
    (e: unknown) => {
      if (e instanceof NotFoundError || e instanceof ForbiddenError) return undefined;
      throw e;
    },
  ));
  const view = { ...parsed, company: company || undefined, cf: cf?.length ? cf : undefined };
  // As the list page: without org.member.read the owner names stay empty.
  const members = await loadMemberOptions(ctx).catch((e: unknown) => {
    if (e instanceof ForbiddenError) return [];
    throw e;
  });
  const owners = new Map(members.map((m) => [m.id, m.name]));

  const rows: (string | null)[][] = [];
  let cursor: string | undefined;
  do {
    // 499 "client closed request": a partial file is neither sent nor audited.
    if (request.signal.aborted) return empty(499);
    const page = await listDeals(ctx, { ...view, limit: 100, cursor });
    for (const d of page.items) {
      rows.push([
        d.name, fromMinor(d.amount, d.currency), d.currency, d.stageName, t(`crm.deal.status.${d.status}` as MessageKey),
        d.companyName, d.personName, owners.get(d.ownerId) ?? null, d.expectedCloseDate, d.createdAt.toISOString().slice(0, 10),
      ]);
    }
    cursor = page.nextCursor ?? undefined;
  } while (cursor && rows.length < IMPORT_LIMITS.maxExportRows);
  if (request.signal.aborted) return empty(499);
  const truncated = !!cursor || rows.length > IMPORT_LIMITS.maxExportRows;
  const kept = rows.slice(0, IMPORT_LIMITS.maxExportRows);
  // Audit before the file leaves: if the write fails, the request fails.
  await recordDealExport(ctx, { count: kept.length, view });
  return new Response("\uFEFF" + toCsv(HEADER.map((k) => t(k)), kept), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="deals-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
      ...(truncated && { "X-Orbit-Export-Truncated": "1" }),
    },
  });
}
