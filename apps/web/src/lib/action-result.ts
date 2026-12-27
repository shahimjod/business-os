import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@orbit/core";
import { en, t, type MessageKey } from "@orbit/core/i18n";

/** What a settings server action returns to its client form. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  /** `orgSwitched`: another organization is active than the page shows, so nothing was done (`inShownOrg`). */
  | { ok: false; fieldErrors?: Record<string, string>; toast?: string; orgSwitched?: true };

/** For actions whose client needs only success or failure: drops the success payload. */
export const done = (r: ActionResult<unknown>): ActionResult => (r.ok ? { ok: true, data: undefined } : r);

type Issue = ValidationError["issues"][number];

const catalog = (key: string, fallback: MessageKey): string => t(key in en ? (key as MessageKey) : fallback);

function fieldMessage(i: Issue): string {
  const x = i as Issue & { format?: string; minimum?: number | bigint; origin?: string };
  if (x.code === "invalid_format" && x.format === "email") return t("errors.email");
  if (x.code === "too_small" && Number(x.minimum) === 1 && x.origin === "string") return t("errors.required");
  if (x.code === "too_small" && Number(x.minimum) === 1 && x.origin === undefined) return t("errors.required");
  if (i.path[0] === "website" && (x.format === "url" || x.code === "custom")) return t("errors.website");
  return t("errors.invalid");
}

/**
 * Runs a service call and maps domain errors for the UI: validation -> inline field errors,
 * forbidden / conflict / not-found -> toast text. Anything else (including Next redirects) is rethrown.
 */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof ValidationError) {
      const fieldErrors: Record<string, string> = {};
      for (const i of e.issues) fieldErrors[String(i.path[0] ?? "form")] ??= fieldMessage(i);
      return { ok: false, fieldErrors };
    }
    if (e instanceof ConflictError) return { ok: false, toast: catalog(`errors.${e.message}`, "errors.conflict") };
    if (e instanceof ForbiddenError) {
      const code = e.message.replace(/^Missing permission: /, "");
      return { ok: false, toast: catalog(`errors.${code}`, "errors.forbidden") };
    }
    if (e instanceof NotFoundError) return { ok: false, toast: t("errors.notFound") };
    throw e;
  }
}
