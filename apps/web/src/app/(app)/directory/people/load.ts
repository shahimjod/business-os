import { listPeople, type PersonViewQuery } from "@orbit/module-directory/service";
import type { RequestContext } from "@orbit/core";

export const PAGE_LIMIT = 50;

/** One keyset page plus the names of the companies on it (unreadable or missing companies get no name, hence no link). */
export async function loadPeoplePage(ctx: RequestContext, view: PersonViewQuery, cursor?: string) {
  const page = await listPeople(ctx, { ...view, limit: PAGE_LIMIT, ...(cursor ? { cursor } : {}) });
  // listPeople names only companies the caller may read; others get no link.
  const companyNames: Record<string, string> = {};
  for (const p of page.items) if (p.companyId && p.companyName) companyNames[p.companyId] = p.companyName;
  return { items: page.items, nextCursor: page.nextCursor, companyNames };
}
