"use server";
import { archivePerson, listCompanies, restorePerson, setPersonOwner, updatePerson } from "@orbit/module-directory/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";

export type PersonForm = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  jobTitle: string;
  companyId: string | null;
  /** Set only when the owner changed. */
  ownerId?: string;
};

export async function savePersonAction(f: PersonForm): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(
    await runAction(async () => {
      // Blank strings become null in the schema; companyId null unlinks.
      await updatePerson(ctx, {
        id: f.id,
        firstName: f.firstName,
        lastName: f.lastName,
        email: f.email,
        phone: f.phone,
        jobTitle: f.jobTitle,
        companyId: f.companyId,
      });
      if (f.ownerId) await setPersonOwner(ctx, { id: f.id, ownerId: f.ownerId });
    }),
  );
}

export async function archivePersonAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => archivePerson(ctx, { id })));
}

export async function restorePersonAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => restorePerson(ctx, { id })));
}

/** First 20 companies matching q (name or domain) for the company picker. */
export async function searchCompaniesAction(q: string): Promise<ActionResult<{ id: string; name: string }[]>> {
  const ctx = await getRequestContext();
  return runAction(async () => {
    const page = await listCompanies(ctx, { q: q.trim() || undefined, limit: 20 });
    return page.items.map((c) => ({ id: c.id, name: c.name }));
  });
}
