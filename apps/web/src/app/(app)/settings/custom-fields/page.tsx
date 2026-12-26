import { forbidden } from "next/navigation";
import { FIELD_TYPES, listFieldDefinitions } from "@orbit/core/custom-fields";
import { CustomFieldsView } from "@/components/settings/custom-fields-view";
import { guardPage } from "@/lib/settings-guard";

// Reads the session; instant-navigation validation renders without one and hits the login redirect.
export const instant = false;

export default async function CustomFieldsPage() {
  const { ctx, can } = await guardPage("org.field.manage");
  if (!can("directory.company.read") || !can("directory.person.read") || !can("crm.deal.read")) forbidden(); // listFieldDefinitions reads with these
  const [company, person, deal] = await Promise.all(
    (["company", "person", "deal"] as const).map(async (objectType) =>
      (await listFieldDefinitions(ctx, { objectType, includeArchived: true })).map((d) => ({
        id: d.id,
        label: d.label,
        type: d.type,
        helpText: d.helpText,
        required: d.required,
        options: d.options,
        archived: d.archivedAt !== null,
        updatedAt: d.updatedAt.toISOString(),
      })),
    ),
  );
  return <CustomFieldsView fields={{ company: company!, person: person!, deal: deal! }} types={FIELD_TYPES} />;
}
