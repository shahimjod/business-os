import { ForbiddenError, type RequestContext } from "@orbit/core";
import { formatCustomFieldValue, listFieldDefinitions, type FieldObjectType, type FieldType } from "@orbit/core/custom-fields";
import { getOrganization } from "@orbit/module-org/service";
import { loadCurrencies } from "@/app/(app)/crm/deals/load";
import { customForm, NO_CUSTOM_FIELDS, type CustomFields, type CustomForm } from "./values";

/** The active fields of an object type, with what their inputs need. Server only: client components get the result as props. */
export async function loadCustomFields(ctx: RequestContext, objectType: FieldObjectType): Promise<CustomFields> {
  const defs = await listFieldDefinitions(ctx, { objectType });
  const has = (type: FieldType) => defs.some((d) => d.type === type);
  const [currencies, org] = await Promise.all([
    has("money") ? loadCurrencies(ctx) : NO_CUSTOM_FIELDS.currencies,
    has("datetime")
      ? getOrganization(ctx, {}).catch((e: unknown) => {
          if (e instanceof ForbiddenError) return null; // without org.settings.read: UTC
          throw e;
        })
      : null,
  ]);
  return {
    defs: defs.map(({ key, label, type, helpText, required, options }) => ({ key, label, type, helpText, required, options })),
    currencies,
    timeZone: org?.timeZone ?? NO_CUSTOM_FIELDS.timeZone,
  };
}

/** Key to label for the timeline, archived fields included. */
export async function loadCustomFieldLabels(ctx: RequestContext, objectType: FieldObjectType): Promise<Record<string, string>> {
  const defs = await listFieldDefinitions(ctx, { objectType, includeArchived: true });
  return Object.fromEntries(defs.map((d) => [d.key, d.label]));
}

/** One record's custom fields: `form` to edit, `texts` to read (formatted here, the formatter is server only). */
export type RecordCustomFields = { fields: CustomFields; form: CustomForm; texts: Record<string, string> };

export const recordCustomFields = (fields: CustomFields, stored: Record<string, unknown>): RecordCustomFields => ({
  fields,
  form: customForm(fields, stored),
  texts: Object.fromEntries(
    fields.defs.map((d) => [
      d.key,
      formatCustomFieldValue({ ...d, archivedAt: null }, Object.hasOwn(stored, d.key) ? stored[d.key] : undefined, { timeZone: fields.timeZone }),
    ]),
  ),
});
