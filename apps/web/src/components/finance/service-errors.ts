import { ConflictError, ValidationError } from "@orbit/core";
import { t, type MessageKey } from "@orbit/core/i18n";
import type { FieldConflict } from "@orbit/module-finance/service";
import { runAction, type ActionResult } from "@/lib/action-result";

/**
 * `runAction` for the settings of the books. It names a field by the first part of its path only, so the parts of an address are
 * joined first ("address.city"). A conflict that names its fields is shown there instead of in a toast. A taken tax rate name needs another text than on the tax rate page, where the user chose the name.
 */
export async function runBooksAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  let conflict: FieldConflict | undefined;
  const result = await runAction(async () => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ConflictError && "fields" in e) conflict = e as FieldConflict;
      if (e instanceof ValidationError) throw new ValidationError(e.issues.map((i) => ({ ...i, path: [i.path.join(".")] })));
      if (e instanceof ConflictError && e.message === "tax_rate_name_taken") throw new ConflictError("books_tax_rate_name_taken");
      throw e;
    }
  });
  if (!conflict) return result;
  const text = t(`errors.${conflict.message}` as MessageKey);
  return { ok: false, fieldErrors: Object.fromEntries(conflict.fields.map((f) => [f, text])) };
}
