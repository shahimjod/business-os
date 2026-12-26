import { fieldDefinitions } from "@orbit/db";

export const FIELD_OBJECT_TYPES = ["company", "person", "deal"] as const;
export type FieldObjectType = (typeof FIELD_OBJECT_TYPES)[number];

export const FIELD_TYPES = fieldDefinitions.type.enumValues;
export type FieldType = (typeof FIELD_TYPES)[number];

export type SelectOption = { value: string; label: string; archived?: boolean };
/** Stored in field_definitions.options: `options` for select types, `min`/`max` for number, null otherwise. */
export type FieldOptions = { options?: SelectOption[]; min?: number; max?: number } | null;

export type FieldDefinition = Omit<typeof fieldDefinitions.$inferSelect, "objectType" | "type" | "options"> & {
  objectType: FieldObjectType;
  type: FieldType;
  options: FieldOptions;
};

/** What validation needs from a definition. */
export type FieldDefinitionLike = Pick<FieldDefinition, "key" | "type" | "required" | "options" | "archivedAt">;
