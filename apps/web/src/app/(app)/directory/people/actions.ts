"use server";
import { mergePeople, undoMerge } from "@orbit/module-crm/service";
import {
  bulkArchivePeople,
  bulkRestorePeople,
  bulkSetPersonOwner,
  createPerson,
  listCompanies,
  personViewQuery,
  type BulkResult,
} from "@orbit/module-directory/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import { inShownOrg } from "@/lib/shown-org";
import { loadPeoplePage } from "./load";

export type NewPersonInput = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  jobTitle: string;
  companyId: string | null;
  customFields: Record<string, unknown>;
};

export async function createPersonAction(shownOrg: unknown, f: NewPersonInput): Promise<ActionResult<{ id: string }>> {
  return inShownOrg(shownOrg, async (ctx) => {
    const r = await runAction(() => byCustomField(createPerson(ctx, { ...f, companyId: f.companyId ?? undefined })));
    return r.ok ? { ok: true, data: { id: r.data.id } } : r;
  });
}

export async function bulkArchivePeopleAction(shownOrg: unknown, ids: string[]): Promise<ActionResult<BulkResult>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => bulkArchivePeople(ctx, { ids })));
}

export async function bulkRestorePeopleAction(shownOrg: unknown, ids: string[]): Promise<ActionResult<BulkResult>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => bulkRestorePeople(ctx, { ids })));
}

export async function bulkSetPersonOwnerAction(shownOrg: unknown, ids: string[], ownerId: string): Promise<ActionResult<BulkResult>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => bulkSetPersonOwner(ctx, { ids, ownerId })));
}

export async function mergePeopleAction(shownOrg: unknown, keptId: string, mergedId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => mergePeople(ctx, { keptId, mergedId }))));
}

export async function undoPersonMergeAction(shownOrg: unknown, keptId: string, mergedId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => undoMerge(ctx, { kind: "person", keptId, mergedId }))));
}

/** Company picker search (name or domain); empty when the caller cannot read companies. */
export async function searchCompaniesAction(q: string): Promise<{ value: string; label: string }[]> {
  const ctx = await getRequestContext();
  const r = await runAction(() => listCompanies(ctx, { q: q.trim() || undefined, limit: 20 }));
  return r.ok ? r.data.items.map((c) => ({ value: c.id, label: c.name })) : [];
}

/** Next keyset page for the current URL view. */
export async function loadMorePeopleAction(view: unknown, cursor: string) {
  const ctx = await getRequestContext();
  return loadPeoplePage(ctx, personViewQuery.parse(view), cursor);
}
