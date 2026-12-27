"use server";
import { mergeCompanies, undoMerge } from "@orbit/module-crm/service";
import { bulkArchiveCompanies, bulkRestoreCompanies, bulkSetCompanyOwner, createCompany, listCompanies, setCompanyOwner } from "@orbit/module-directory/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";
import { toRow, type CompanyRow, type ListView } from "./rows";

type Bulk = { changed: string[]; skipped: number };

export async function loadMoreCompaniesAction(shownOrg: unknown, view: ListView, cursor: string): Promise<ActionResult<{ rows: CompanyRow[]; nextCursor: string | null }>> {
  return inShownOrg(shownOrg, async (ctx) => {
    const r = await runAction(() => listCompanies(ctx, { ...view, cursor }));
    return r.ok ? { ok: true, data: { rows: r.data.items.map(toRow), nextCursor: r.data.nextCursor } } : r;
  });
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

export async function bulkArchiveCompaniesAction(shownOrg: unknown, ids: string[]): Promise<ActionResult<Bulk>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => bulkArchiveCompanies(ctx, { ids })));
}

export async function bulkRestoreCompaniesAction(shownOrg: unknown, ids: string[]): Promise<ActionResult<Bulk>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => bulkRestoreCompanies(ctx, { ids })));
}

export async function bulkSetCompanyOwnerAction(shownOrg: unknown, ids: string[], ownerId: string): Promise<ActionResult<Bulk>> {
  return inShownOrg(shownOrg, (ctx) => runAction(() => bulkSetCompanyOwner(ctx, { ids, ownerId })));
}

export async function mergeCompaniesAction(shownOrg: unknown, keptId: string, mergedId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => mergeCompanies(ctx, { keptId, mergedId }))));
}

export async function undoCompanyMergeAction(shownOrg: unknown, keptId: string, mergedId: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => undoMerge(ctx, { kind: "company", keptId, mergedId }))));
}
