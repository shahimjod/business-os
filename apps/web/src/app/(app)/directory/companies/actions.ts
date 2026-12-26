"use server";
import { bulkArchiveCompanies, bulkRestoreCompanies, bulkSetCompanyOwner, createCompany, listCompanies, setCompanyOwner } from "@orbit/module-directory/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import { inShownOrg } from "@/lib/shown-org";
import { toRow, type CompanyRow, type ListView } from "./rows";

type Bulk = { changed: string[]; skipped: number };

export async function loadMoreCompaniesAction(view: ListView, cursor: string): Promise<ActionResult<{ rows: CompanyRow[]; nextCursor: string | null }>> {
  const ctx = await getRequestContext();
  const r = await runAction(() => listCompanies(ctx, { ...view, cursor }));
  return r.ok ? { ok: true, data: { rows: r.data.items.map(toRow), nextCursor: r.data.nextCursor } } : r;
}

export type NewCompany = { name: string; domain: string; website: string; phone: string; industry: string; customFields: Record<string, unknown>; ownerId: string | null };

/** The service makes the creator the owner; another owner is a second step, reported separately so the create is not lost. */
export async function createCompanyAction(shownOrg: unknown, f: NewCompany): Promise<ActionResult<{ id: string; ownerError?: string }>> {
  return inShownOrg(shownOrg, async (ctx) => {
    const { ownerId, ...fields } = f;
    const r = await runAction(() => byCustomField(createCompany(ctx, fields)));
    if (!r.ok) return r;
    if (!ownerId || ownerId === ctx.userId) return { ok: true, data: { id: r.data.id } };
    const o = await runAction(() => setCompanyOwner(ctx, { id: r.data.id, ownerId }));
    return { ok: true, data: { id: r.data.id, ...(o.ok ? {} : { ownerError: o.toast ?? "" }) } };
  });
}

export async function bulkArchiveCompaniesAction(ids: string[]): Promise<ActionResult<Bulk>> {
  const ctx = await getRequestContext();
  return runAction(() => bulkArchiveCompanies(ctx, { ids }));
}

export async function bulkRestoreCompaniesAction(ids: string[]): Promise<ActionResult<Bulk>> {
  const ctx = await getRequestContext();
  return runAction(() => bulkRestoreCompanies(ctx, { ids }));
}

export async function bulkSetCompanyOwnerAction(ids: string[], ownerId: string): Promise<ActionResult<Bulk>> {
  const ctx = await getRequestContext();
  return runAction(() => bulkSetCompanyOwner(ctx, { ids, ownerId }));
}
