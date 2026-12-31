import { ConflictError, ValidationError } from "@orbit/core";
import { runAction, type ActionResult } from "@/lib/action-result";

/**
 * `runAction` for the settings of the books. It names a field by the first part of its path only, so the parts of an address are
 * joined first ("address.city"). A taken tax rate name needs another text than on the tax rate page, where the user chose the name.
 */
export const runBooksAction = <T>(fn: () => Promise<T>): Promise<ActionResult<T>> =>
  runAction(async () => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ValidationError) throw new ValidationError(e.issues.map((i) => ({ ...i, path: [i.path.join(".")] })));
      if (e instanceof ConflictError && e.message === "tax_rate_name_taken") throw new ConflictError("books_tax_rate_name_taken");
      throw e;
    }
  });
