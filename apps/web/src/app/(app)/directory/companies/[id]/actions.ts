"use server";
import { archiveCompany, createPerson, restoreCompany, setCompanyOwner, updateCompany } from "@orbit/module-directory/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";

/** `fields` holds only changed company fields (see company-form.ts diffCompany); `ownerId` only when the owner changed. */
/** `saved` tells the form the fields are stored even if the owner step then failed. */
export async function saveCompanyAction(shownOrg: unknown, id: string, fields: Record<string, unknown>, ownerId?: string): Promise<ActionResult & { saved?: boolean }> {
  return inShownOrg(shownOrg, async (ctx) => {
    let saved = false;
    const r = await runAction(async () => {
      if (Object.keys(fields).length) {
        await byCustomField(updateCompany(ctx, { ...fields, id }));
        saved = true;
      }
      if (ownerId) await setCompanyOwner(ctx, { id, ownerId });
    });
    return { ...done(r), saved };
  });
}

export async function archiveCompanyAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveCompany(ctx, { id }))));
}

export async function restoreCompanyAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => restoreCompany(ctx, { id }))));
}

export type NewPersonInput = { firstName: string; lastName: string; email: string; jobTitle: string; companyId: string; customFields: Record<string, unknown> };

export async function addPersonAction(shownOrg: unknown, f: NewPersonInput): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) =>
    done(
      await runAction(() =>
        byCustomField(
          createPerson(ctx, { firstName: f.firstName, lastName: f.lastName, email: f.email, jobTitle: f.jobTitle, companyId: f.companyId, customFields: f.customFields }),
        ),
      ),
    ),
  );
}
