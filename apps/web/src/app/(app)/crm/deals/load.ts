import { ForbiddenError, NotFoundError, type RequestContext } from "@orbit/core";
import { listDeals, type DealRow, type DealViewQuery } from "@orbit/module-crm/service";
import { getCompany } from "@orbit/module-directory/service";
import { getOrganization, listCurrencies } from "@orbit/module-org/service";

export const PAGE_LIMIT = 50;

/** Only what the list shows: a whole row also carries its custom fields. */
const toRow = (d: DealRow) => ({
  id: d.id,
  name: d.name,
  amount: d.amount,
  currency: d.currency,
  stageName: d.stageName,
  status: d.status,
  companyId: d.companyId,
  companyName: d.companyName,
  personId: d.personId,
  personName: d.personName,
  ownerId: d.ownerId,
  expectedCloseDate: d.expectedCloseDate,
  createdAt: d.createdAt,
  archivedAt: d.archivedAt,
});

export async function loadDealsPage(ctx: RequestContext, view: DealViewQuery, cursor?: string) {
  const page = await listDeals(ctx, { ...view, limit: PAGE_LIMIT, ...(cursor ? { cursor } : {}) });
  return { items: page.items.map(toRow), nextCursor: page.nextCursor, today: page.today };
}

/** The company of the list's filter. Unknown or unreadable: null, no filter. Any other error must not show the unfiltered list. */
export async function loadCompanyFilter(ctx: RequestContext, id: string | undefined): Promise<{ id: string; name: string } | null> {
  if (!id) return null;
  try {
    return await getCompany(ctx, { id });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) return null;
    throw e;
  }
}

/** Enabled currency codes and the base currency. Without org.settings.read: no choice, the service defaults to the base currency. */
export async function loadCurrencies(ctx: RequestContext): Promise<{ base: string | null; codes: string[] }> {
  try {
    const [list, org] = await Promise.all([listCurrencies(ctx, {}), getOrganization(ctx, {})]);
    return { base: org.baseCurrency, codes: list.filter((c) => c.enabled).map((c) => c.code) };
  } catch (e) {
    if (e instanceof ForbiddenError) return { base: null, codes: [] };
    throw e;
  }
}
