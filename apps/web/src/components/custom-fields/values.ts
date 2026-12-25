import { t } from "@orbit/core/i18n";
import type { FieldDefinition } from "@orbit/core/custom-fields";
import { amountError, fromMinor, misplacedSeparator, toMinor } from "../crm/money";

export type CustomFieldDef = Pick<FieldDefinition, "key" | "label" | "type" | "helpText" | "required" | "options">;
/** What the custom field inputs of one object type need, loaded on the server (load.ts). */
export type CustomFields = { defs: CustomFieldDef[]; currencies: { base: string | null; codes: string[] }; timeZone: string };
export const NO_CUSTOM_FIELDS: CustomFields = { defs: [], currencies: { base: null, codes: [] }, timeZone: "UTC" };

export type MoneyInput = { amount: string; currency: string };
export type FieldInput = string | string[] | boolean | null | MoneyInput;
/** Editable values by field key. A missing key is a blank field. */
export type CustomForm = Record<string, FieldInput>;

const isMoney = (v: unknown): v is MoneyInput =>
  typeof v === "object" && v !== null && "amount" in v && "currency" in v && typeof v.amount === "string" && typeof v.currency === "string";

const blank = (def: CustomFieldDef, { currencies }: CustomFields): FieldInput =>
  def.type === "money"
    ? { amount: "", currency: currencies.base ?? currencies.codes[0] ?? "" }
    : def.type === "multi_select" ? [] : def.type === "boolean" ? null : "";

/** Own keys only: a field key such as "constructor" must not resolve through Object.prototype. */
export const inputOf = (fields: CustomFields, form: CustomForm, def: CustomFieldDef): FieldInput =>
  Object.hasOwn(form, def.key) ? form[def.key]! : blank(def, fields);

// "sv-SE" writes YYYY-MM-DD HH:mm, the format of a datetime-local input.
const isoToLocal = (at: string | number, timeZone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(at)).replace(" ", "T");

/** The instant of a wall-clock time in a time zone; null when it is unreadable or skipped by a clock change. */
export function localToIso(local: string, timeZone: string): string | null {
  const wall = Date.parse(`${local}:00Z`);
  if (Number.isNaN(wall)) return null;
  let at = wall;
  // Twice: the offset at the first guess can be the one from the other side of a clock change.
  for (let i = 0; i < 2; i++) at -= Date.parse(`${isoToLocal(at, timeZone)}:00Z`) - wall;
  return isoToLocal(at, timeZone) === local ? new Date(at).toISOString() : null;
}

/** Undefined for a value of another shape (stored before the field was defined): it shows as blank. */
function toInput(def: CustomFieldDef, v: unknown, timeZone: string): FieldInput | undefined {
  switch (def.type) {
    case "number":
      return typeof v === "number" ? String(v) : undefined;
    case "boolean":
      return typeof v === "boolean" ? v : undefined;
    case "multi_select":
      return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : undefined;
    case "money":
      try {
        if (!isMoney(v)) return undefined;
        const minor = BigInt(v.amount);
        return { amount: `${minor < 0n ? "-" : ""}${fromMinor(minor < 0n ? -minor : minor, v.currency)}`, currency: v.currency };
      } catch {
        return undefined;
      }
    case "datetime":
      return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? isoToLocal(v, timeZone) : undefined;
    default:
      return typeof v === "string" ? v : undefined;
  }
}

export const customForm = (fields: CustomFields, stored: Record<string, unknown>): CustomForm =>
  Object.fromEntries(
    fields.defs.map((d) => [d.key, (Object.hasOwn(stored, d.key) ? toInput(d, stored[d.key], fields.timeZone) : undefined) ?? blank(d, fields)]),
  );

/**
 * A field restored while a form is open is in neither the typed values nor the snapshot: it joins both once, with the
 * stored value, so a later change by someone else is never overwritten. Returns `held` itself when nothing is new.
 */
export const adoptNewFields = (server: CustomForm, held: CustomForm): CustomForm =>
  Object.keys(server).every((k) => Object.hasOwn(held, k)) ? held : { ...server, ...held };

/** The value to send; null clears. Unreadable text goes out in a form the service rejects, so the error shows at the field. */
function toValue(def: CustomFieldDef, v: FieldInput, timeZone: string): unknown {
  if (Array.isArray(v)) return v.length ? v : null;
  if (isMoney(v)) {
    const typed = v.amount.trim();
    if (!typed) return null;
    const r = toMinor(typed.replace(/^-/, ""), v.currency);
    return { amount: r.ok ? (typed.startsWith("-") ? -r.amount : r.amount).toString() : "invalid", currency: v.currency };
  }
  if (typeof v !== "string") return v;
  const s = v.trim();
  if (!s) return null;
  if (def.type === "number") {
    const plain = misplacedSeparator(s) ? s : s.replace(/[\s,]/g, "");
    return /^-?\d+(\.\d+)?$/.test(plain) && Math.abs(Number(plain)) <= Number.MAX_SAFE_INTEGER ? Number(plain) : s;
  }
  if (def.type === "datetime") return localToIso(s, timeZone) ?? s;
  return s;
}

/** Same value for the user: outer spaces, option order and the currency of a blank amount do not count. */
const comparable = (v: FieldInput) =>
  JSON.stringify(typeof v === "string" ? v.trim() : Array.isArray(v) ? [...v].sort() : isMoney(v) ? (v.amount.trim() ? [v.amount.trim(), v.currency] : "") : v);

/** Only the fields the user changed. Empty object = nothing to save. */
export function diffCustomFields(fields: CustomFields, base: CustomForm, next: CustomForm): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const d of fields.defs) {
    const v = inputOf(fields, next, d);
    if (comparable(v) !== comparable(inputOf(fields, base, d))) out[d.key] = toValue(d, v, fields.timeZone);
  }
  return out;
}

/** Only filled fields. A required checkbox left unticked means No; an optional one stays empty. */
export function createCustomFields(fields: CustomFields, form: CustomForm): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const d of fields.defs) {
    const v = toValue(d, inputOf(fields, form, d), fields.timeZone) ?? (d.type === "boolean" && d.required ? false : null);
    if (v !== null) out[d.key] = v;
  }
  return out;
}

/** Selectable options: the active ones, plus archived ones the record still holds. */
export const optionsFor = (def: CustomFieldDef, held: readonly string[]) => (def.options?.options ?? []).filter((o) => !o.archived || held.includes(o.value));

/** Error keys that have an input to show at (see hasUnplacedError). */
export const customFieldErrorKeys = (fields: CustomFields) => fields.defs.map((d) => errorKey(d));
export const errorKey = (def: CustomFieldDef) => `customFields.${def.key}`;

/** A refused custom field can mean its definition changed since the page loaded: refresh to get the current ones. */
export const customFieldRefused = (errors: Record<string, string> | undefined) => Object.keys(errors ?? {}).some((k) => k.startsWith("customFields."));

/**
 * Errors for inputs that must not be sent, null when there are none. Check before every submit. The browser reports a
 * half-typed or impossible date as "", which would clear the stored value; a misplaced separator in an input marked
 * `data-amount` would be refused with a less useful message. The inputs carry their error key as `name`.
 */
export function unreadableInputs(form: HTMLFormElement): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const e of Array.from(form.elements)) {
    if (!(e instanceof HTMLInputElement) || !e.name) continue;
    if (e.validity.badInput) out[e.name] = t("errors.invalid");
    else if ("amount" in e.dataset && misplacedSeparator(e.value)) out[e.name] = amountError(e.value);
  }
  return Object.keys(out).length ? out : null;
}
