import { ConflictError, ValidationError } from "@orbit/core";

/**
 * runAction keeps one error per top-level field, so every custom field error would land on "customFields".
 * This gives each its own key, "customFields.<key>", inside a runAction call.
 * The size limit covers all fields together, so it has no input to show at: it becomes a toast.
 */
export async function byCustomField<T>(saving: Promise<T>): Promise<T> {
  try {
    return await saving;
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    if (e.issues.some((i) => i.path[0] === "customFields" && i.path.length === 1 && i.code === "custom")) throw new ConflictError("custom_fields_too_large");
    throw new ValidationError(
      e.issues.map((i) => {
        if (i.path[0] !== "customFields" || i.path.length < 2) return i;
        const path = [`customFields.${String(i.path[1])}`];
        // The issue shape runAction words as "This field is required."
        return i.message === "required" ? { code: "too_small", origin: "string", minimum: 1, path, message: i.message, input: undefined } : { ...i, path };
      }),
    );
  }
}
