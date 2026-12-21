import { getCompany, listPeople, type PersonViewQuery } from "@orbit/module-directory/service";
import type { RequestContext } from "@orbit/core";

export const PAGE_LIMIT = 50;

/** One keyset page plus the names of the companies on it (unreadable or missing companies get no name, hence no link). */
export async function loadPeoplePage(ctx: RequestContext, view: PersonViewQuery, cursor?: string) {
  const page = await listPeople(ctx, { ...view, limit: PAGE_LIMIT, ...(cursor ? { cursor } : {}) });
  const ids = [...new Set(page.items.flatMap((p) => (p.companyId ? [p.companyId] : [])))];
  const companyNames: Record<string, string> = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        companyNames[id] = (await getCompany(ctx, { id })).name;
      } catch {
        // not readable: shown without a link
      }
    }),
  );
  return { items: page.items, nextCursor: page.nextCursor, companyNames };
}
