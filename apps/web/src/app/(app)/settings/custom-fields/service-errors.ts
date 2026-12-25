import { ConflictError, ValidationError } from "@orbit/core";
import type { MessageKey } from "@orbit/core/i18n";

/** Service errors the generic mapping would blur into "conflict" or "check this value". */
export function serviceErrorKey(e: unknown): MessageKey | undefined {
  if (e instanceof ConflictError) {
    if (/^at most \d+ active fields/.test(e.message)) return "settings.customFields.activeLimit";
    if (/^at most \d+ fields/.test(e.message)) return "settings.customFields.totalLimit";
    if (e.message === "field_changed") return "settings.customFields.changed";
    if (e.message === "label_taken") return "settings.customFields.labelTaken";
    if (e.message === "option_label_taken") return "settings.customFields.optionLabelTaken";
    if (e.message === "field_key_taken") return "settings.customFields.keyTaken";
  }
  // Another admin added an option since this form opened.
  if (e instanceof ValidationError && e.issues.some((i) => i.message.startsWith("options cannot be removed"))) return "errors.conflict";
  return undefined;
}
