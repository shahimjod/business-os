"use server";
import { createDeal, dealViewQuery } from "@orbit/module-crm/service";
import { listPeople } from "@orbit/module-directory/service";
import { byCustomField } from "@/components/custom-fields/errors";
import type { PersonOption } from "@/components/crm/link-options";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import { inShownOrg } from "@/lib/shown-org";
import { loadDealsPage } from "./load";

export type NewDealInput = {
  name: string;
  amount: bigint | null;
  currency: string | null;
  pipelineId: string | null;
  stageId: string | null;
  companyId: string | null;
  personId: string | null;
  expectedCloseDate: string;
  customFields: Record<string, unknown>;
};

export async function createDealAction(shownOrg: unknown, f: NewDealInput): Promise<ActionResult<{ id: string }>> {
  return inShownOrg(shownOrg, async (ctx) => {
    const r = await runAction(() =>
      byCustomField(createDeal(ctx, {
        name: f.name,
        amount: f.amount ?? undefined,
        currency: f.currency ?? undefined,
        pipelineId: f.pipelineId ?? undefined,
        stageId: f.stageId ?? undefined,
        companyId: f.companyId,
        personId: f.personId,
        expectedCloseDate: f.expectedCloseDate,
        customFields: f.customFields,
      })),
    );
    return r.ok ? { ok: true, data: { id: r.data.id } } : r;
  });
}

/** Person picker search (name or email); empty when the caller cannot read people. `company`: the person's, if the caller may read it. */
export async function searchPeopleAction(q: string): Promise<PersonOption[]> {
  const ctx = await getRequestContext();
  const r = await runAction(() => listPeople(ctx, { q: q.trim() || undefined, limit: 20 }));
  return r.ok ? r.data.items.map((p) => ({
    value: p.id,
    label: [p.firstName, p.lastName].filter(Boolean).join(" "),
    // Not an archived one: the company picker does not offer it either.
    ...(p.companyId && p.companyName && !p.companyArchived ? { company: { value: p.companyId, label: p.companyName } } : {}),
  })) : [];
}

/** Next keyset page for the current URL view. */
export async function loadMoreDealsAction(shownOrg: unknown, view: unknown, cursor: string): Promise<ActionResult<Awaited<ReturnType<typeof loadDealsPage>>>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => loadDealsPage(ctx, dealViewQuery.parse(view), cursor)));
}
