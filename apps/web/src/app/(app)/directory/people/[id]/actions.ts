"use server";
import { archivePerson, restorePerson, setPersonOwner, updatePerson } from "@orbit/module-directory/service";
import { byCustomField } from "@/components/custom-fields/errors";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { getRequestContext } from "@/lib/request-context";
import type { PersonFields } from "./person-form";

/** `changes` holds only edited fields; `saved` tells the form they are stored even if the owner step then failed. */
export async function savePersonAction(id: string, changes: Partial<PersonFields> & { customFields?: Record<string, unknown> }, ownerId?: string): Promise<ActionResult & { saved?: boolean }> {
  const ctx = await getRequestContext();
  let saved = false;
  const r = await runAction(async () => {
    // Blank strings become null in the schema; companyId null unlinks.
    if (Object.keys(changes).length) {
      await byCustomField(updatePerson(ctx, { ...changes, id }));
      saved = true;
    }
    if (ownerId) await setPersonOwner(ctx, { id, ownerId });
  });
  return { ...done(r), saved };
}

export async function archivePersonAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => archivePerson(ctx, { id })));
}

export async function restorePersonAction(id: string): Promise<ActionResult> {
  const ctx = await getRequestContext();
  return done(await runAction(() => restorePerson(ctx, { id })));
}
