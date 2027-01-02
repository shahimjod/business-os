// Relative imports only: the integration test loads this file and vitest has no "@/" alias.
import { t, type MessageKey } from "@orbit/core/i18n";
import { countDealExport, dealViewQuery, listDeals, recordDealExport } from "@orbit/module-crm/service";
import { parseView } from "../../../../../components/directory/parse-view";
import { fromMinor } from "../../../../../components/money";
import { aborted, admit, allRows, csvResponse, ownerNames, usableFilters } from "../../../../../lib/directory-export";
import { loadCompanyFilter } from "../load";

const HEADER: readonly MessageKey[] = [
  "crm.deal.field.name", "crm.deal.field.amount", "crm.deal.field.currency", "crm.deal.field.stage", "crm.deal.field.status",
  "crm.deal.field.company", "crm.deal.field.person", "crm.deal.field.owner", "crm.deal.field.expectedCloseDate", "crm.deal.field.created",
];

export async function exportDeals(request: Request): Promise<Response> {
  const admitted = await admit(request, "crm.deal.read", (ctx) => countDealExport(ctx, {}));
  if (admitted instanceof Response) return admitted;
  const { ctx, params } = admitted;
  const parsed = parseView(dealViewQuery, params);
  const company = await loadCompanyFilter(ctx, parsed.company);
  const view = { ...parsed, company: company?.id, cf: await usableFilters(ctx, "deal", parsed.cf) };
  const owner = await ownerNames(ctx);
  const result = await allRows(
    request.signal,
    (cursor) => listDeals(ctx, { ...view, limit: 100, cursor }),
    (d) => [
      d.name, fromMinor(d.amount, d.currency), d.currency, d.stageName, t(`crm.deal.status.${d.status}` as MessageKey),
      d.companyName, d.personName, owner(d.ownerId), d.expectedCloseDate, d.createdAt.toISOString().slice(0, 10),
    ],
  );
  if (!result) return aborted();
  const { rows, truncated } = result;
  // Audit before the file leaves: if the write fails, the request fails.
  await recordDealExport(ctx, { count: rows.length, view });
  return csvResponse("deals", HEADER, rows, truncated);
}
