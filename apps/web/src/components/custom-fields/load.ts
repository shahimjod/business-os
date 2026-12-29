import { ForbiddenError, type RequestContext } from "@orbit/core";
import { formatCustomFieldValue, listFieldDefinitions, type FieldObjectType, type FieldType } from "@orbit/core/custom-fields";
import { getOrganization } from "@orbit/module-org/service";
import { loadCurrencies } from "@/app/(app)/crm/deals/load";
import { customForm, NO_CUSTOM_FIELDS, type CustomFields, type CustomForm } from "./values";

export async function loadTimeZone(ctx: RequestContext): Promise<string> {
  try {
    return (await getOrganization(ctx, {})).timeZone;
  } catch (e) {
    if (e instanceof ForbiddenError) return NO_CUSTOM_FIELDS.timeZone; // without org.settings.read: UTC
    throw e;
  }
}

/**
 * One read for a record page. `fields`: the active fields, with what their inputs need. `labels`: key to label for the
 * timeline, archived fields included. Server only: client components get the result as props.
 */
export async function loadCustomFieldsAndLabels(ctx: RequestContext, objectType: FieldObjectType): Promise<{ fields: CustomFields; labels: Record<string, string> }> {
  const all = await listFieldDefinitions(ctx, { objectType, includeArchived: true });
  const defs = all.filter((d) => !d.archivedAt);
  const has = (type: FieldType) => defs.some((d) => d.type === type);
  const [currencies, timeZone] = await Promise.all([
    has("money") ? loadCurrencies(ctx) : NO_CUSTOM_FIELDS.currencies,
    has("datetime") ? loadTimeZone(ctx) : NO_CUSTOM_FIELDS.timeZone,
  ]);
  return {
    fields: {
      defs: defs.map(({ key, label, type, helpText, required, options }) => ({ key, label, type, helpText, required, options })),
      currencies,
      timeZone,
    },
    labels: Object.fromEntries(all.map((d) => [d.key, d.label])),
  };
}

export const loadCustomFields = async (ctx: RequestContext, objectType: FieldObjectType): Promise<CustomFields> => (await loadCustomFieldsAndLabels(ctx, objectType)).fields;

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
