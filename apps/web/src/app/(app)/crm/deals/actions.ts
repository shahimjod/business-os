"use server";
import { createDeal, dealViewQuery } from "@orbit/module-crm/service";
import { listPeople } from "@orbit/module-directory/service";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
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
};

export async function createDealAction(f: NewDealInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getRequestContext();
  const r = await runAction(() =>
    createDeal(ctx, {
      name: f.name,
      amount: f.amount ?? undefined,
      currency: f.currency ?? undefined,
      pipelineId: f.pipelineId ?? undefined,
      stageId: f.stageId ?? undefined,
      companyId: f.companyId,
      personId: f.personId,
      expectedCloseDate: f.expectedCloseDate,
    }),
  );
  return r.ok ? { ok: true, data: { id: r.data.id } } : r;
}

/** People for the picker; empty when the caller cannot read people. */
export async function searchPeopleAction(q: string): Promise<{ id: string; name: string }[]> {
  const ctx = await getRequestContext();
  // shortcut: first 100 people, local filter; switch to Combobox server search
  const r = await runAction(() => listPeople(ctx, { q: q || undefined, limit: 100 }));
  return r.ok ? r.data.items.map((p) => ({ id: p.id, name: [p.firstName, p.lastName].filter(Boolean).join(" ") })) : [];
}

/** Next keyset page for the current URL view. */
export async function loadMoreDealsAction(view: unknown, cursor: string) {
  const ctx = await getRequestContext();
  return loadDealsPage(ctx, dealViewQuery.parse(view), cursor);
}
