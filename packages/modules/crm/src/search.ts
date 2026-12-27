import { noNul } from "@orbit/core/contact";
import { z } from "zod";
import { can, type RequestContext } from "@orbit/core";
import { searchCompanies, searchPeople } from "@orbit/module-directory/service";
import { searchDeals } from "./deals";

export type SearchHit = { kind: "company" | "person" | "deal"; id: string; label: string; detail: string | null; href: string };

export const searchRecordsInput = z.object({ q: z.string().trim().min(2).max(100).refine(noNul) });

const PER_KIND = 5;

/**
 * Companies, people and deals matching `q`, at most 5 each. Each kind runs through its own list query, so permission and read scope match the list pages.
 * Only here the list queries first narrow by the trigram search functions (migration 0023); lists, pickers and the export do not.
 */
export async function searchRecords(ctx: RequestContext, input: { q: string }): Promise<SearchHit[]> {
  const { q } = searchRecordsInput.parse(input);
  const [companies, people, deals] = await Promise.all([
    can(ctx.grants, "directory.company.read") ? searchCompanies(ctx, { q, limit: PER_KIND }) : null,
    can(ctx.grants, "directory.person.read") ? searchPeople(ctx, { q, limit: PER_KIND }) : null,
    can(ctx.grants, "crm.deal.read") ? searchDeals(ctx, { q, limit: PER_KIND, status: "any" }) : null,
  ]);
  return [
    ...(companies?.items ?? []).map((c): SearchHit => ({ kind: "company", id: c.id, label: c.name, detail: c.domain, href: `/directory/companies/${c.id}` })),
    ...(people?.items ?? []).map(
      (p): SearchHit => ({ kind: "person", id: p.id, label: `${p.firstName} ${p.lastName ?? ""}`.trim(), detail: p.email, href: `/directory/people/${p.id}` }),
    ),
    ...(deals?.items ?? []).map((d): SearchHit => ({ kind: "deal", id: d.id, label: d.name, detail: d.stageName, href: `/crm/deals/${d.id}` })),
  ];
}
