import { eq } from "drizzle-orm";
import { tenantCurrencies } from "@orbit/db";
import { ValidationError } from "../kernel/errors";
import type { AppTx } from "../tenancy/with-tenant";
import { loadFieldDefinitions } from "./definitions";
import type { FieldObjectType } from "./types";
import { buildCustomFieldsSchema } from "./validate";

/**
 * Validates customFields against the tenant's definitions (RLS-scoped) in the caller's transaction.
 * create: the full object (required fields enforced). update: merges the sent keys into `current`, null clears;
 * returns undefined when nothing was sent. Stored keys without a definition are dropped; the merged result is
 * capped at `maxJsonChars`.
 */
export async function resolveCustomFields(
  tx: AppTx,
  objectType: FieldObjectType,
  maxJsonChars: number,
  sent: Record<string, unknown> | undefined,
  current?: Record<string, unknown>,
): Promise<Record<string, unknown> | undefined> {
  if (current && sent === undefined) return undefined;
  const defs = await loadFieldDefinitions(tx, objectType);
  const currencies = defs.some((d) => d.type === "money")
    ? (await tx.select({ code: tenantCurrencies.code }).from(tenantCurrencies).where(eq(tenantCurrencies.enabled, true))).map((c) => c.code)
    : [];
  const r = buildCustomFieldsSchema(defs, { mode: current ? "update" : "create", currencies, current }).safeParse(sent ?? {});
  if (!r.success) throw new ValidationError(r.error.issues.map((i) => ({ ...i, path: ["customFields", ...i.path] })));
  const keys = new Set(defs.map((d) => d.key)); // archived included: their stored values are kept
  const merged = Object.fromEntries(Object.entries({ ...current, ...r.data }).filter(([k, v]) => v !== null && keys.has(k)));
  if (JSON.stringify(merged).length > maxJsonChars) {
    throw new ValidationError([{ code: "custom", path: ["customFields"], message: `custom fields must be at most ${maxJsonChars} characters of JSON`, input: undefined }]);
  }
  return merged;
}
