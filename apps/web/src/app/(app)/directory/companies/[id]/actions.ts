"use server";
import { archiveCompany, createPerson, restoreCompany, setCompanyOwner, updateCompany } from "@orbit/module-directory/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

/** `fields` holds only changed company fields (see company-form.ts diffCompany); `ownerId` only when the owner changed. */
export async function saveCompanyAction(id: string, fields: Record<string, unknown>, ownerId?: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(
    await runAction(async () => {
      if (Object.keys(fields).length) await updateCompany(ctx, { ...fields, id });
      if (ownerId) await setCompanyOwner(ctx, { id, ownerId });
    }),
  );
}

export async function archiveCompanyAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => archiveCompany(ctx, { id })));
}

export async function restoreCompanyAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => restoreCompany(ctx, { id })));
}

export type NewPersonInput = { firstName: string; lastName: string; email: string; jobTitle: string; companyId: string };

export async function addPersonAction(f: NewPersonInput): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(
    await runAction(() =>
      createPerson(ctx, { firstName: f.firstName, lastName: f.lastName, email: f.email, jobTitle: f.jobTitle, companyId: f.companyId }),
    ),
  );
}
