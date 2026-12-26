"use server";
import {
  archiveFieldDefinition,
  createFieldDefinition,
  reorderFieldDefinitions,
  restoreFieldDefinition,
  updateFieldDefinition,
  type CreateFieldDefinitionInput,
  type FieldObjectType,
  type UpdateFieldDefinitionInput,
} from "@orbit/core/custom-fields";
import { t, type MessageKey } from "@orbit/core/i18n";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";
import { serviceErrorKey } from "./service-errors";

async function run(fn: () => Promise<unknown>): Promise<ActionResult> {
  let known: MessageKey | undefined;
  const res = await runAction(() =>
    fn().catch((e: unknown) => {
      known = serviceErrorKey(e);
      throw e;
    }),
  );
  return known ? { ok: false, toast: t(known) } : done(res);
}

export async function createFieldAction(shownOrg: unknown, input: CreateFieldDefinitionInput): Promise<ActionResult> {
  return inShownOrg(shownOrg, (ctx) => run(() => createFieldDefinition(ctx, input)));
}

export async function updateFieldAction(shownOrg: unknown, input: UpdateFieldDefinitionInput): Promise<ActionResult> {
  return inShownOrg(shownOrg, (ctx) => run(() => updateFieldDefinition(ctx, input)));
}

export async function archiveFieldAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, (ctx) => run(() => archiveFieldDefinition(ctx, { id })));
}

export async function restoreFieldAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, (ctx) => run(() => restoreFieldDefinition(ctx, { id })));
}

/** `ids` is the full new order of the object type's active fields. */
export async function reorderFieldsAction(shownOrg: unknown, objectType: FieldObjectType, ids: string[]): Promise<ActionResult> {
  return inShownOrg(shownOrg, (ctx) => run(() => reorderFieldDefinitions(ctx, { objectType, ids })));
}
