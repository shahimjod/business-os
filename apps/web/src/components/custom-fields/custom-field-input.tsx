"use client";
import { useId } from "react";
import { t } from "@orbit/core/i18n";
import { FormField, focusRing, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, type FieldControlProps } from "@orbit/ui";
import { textareaClass } from "@/components/crm/task-dialog";
import { CheckField } from "@/components/settings/check-field";
import { errorKey, inputOf, optionsFor, type CustomFieldDef, type CustomFields, type CustomForm, type FieldInput, type MoneyInput } from "./values";

const NONE = "__none__"; // Radix items need a value; option values never start with "_"
const INPUT_MODE = { number: "decimal", email: "email", url: "url", phone: "tel" } as const;
// Long lists (up to 100 options) scroll inside the popup.
const listClass = "max-h-(--radix-select-content-available-height)";

type Props = {
  def: CustomFieldDef;
  fields: CustomFields;
  value: FieldInput;
  /** The value editing started with: an archived option in it stays selectable. */
  base: FieldInput;
  error: string | undefined;
  onChange(value: FieldInput): void;
};

const heldOptions = (v: FieldInput) => (typeof v === "string" ? [v] : Array.isArray(v) ? v : []);

/** One input for a custom field, by type. */
export function CustomFieldInput({ def, fields, value, base, error, onChange }: Props) {
  if (def.type === "multi_select") return <MultiSelect def={def} value={value as string[]} base={base} error={error} onChange={onChange} />;
  const zone = def.type === "datetime" ? t("customFields.timeZone", { zone: fields.timeZone }) : "";
  return (
    // relative: Radix adds a hidden absolute <select>, which would otherwise stretch the page behind the scrolling main area.
    <FormField className="relative" label={def.label} hint={[def.helpText, zone].filter(Boolean).join(" ") || undefined} error={error}>
      {(p) => <Control p={p} def={def} fields={fields} value={value} base={base} onChange={onChange} />}
    </FormField>
  );
}

function Control({ p, def, fields, value, base, onChange }: Omit<Props, "error"> & { p: FieldControlProps }) {
  switch (def.type) {
    case "long_text":
      return <textarea {...p} required={def.required} maxLength={10_000} className={textareaClass} value={value as string} onChange={(e) => onChange(e.target.value)} />;
    case "boolean":
      return <input {...p} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className={`my-2 size-4 accent-(--accent) ${focusRing}`} />;
    case "select":
      return (
        <Select value={value as string} onValueChange={(v) => onChange(v === NONE ? "" : v)} required={def.required}>
          <SelectTrigger {...p}><SelectValue placeholder={t("customFields.none")} /></SelectTrigger>
          <SelectContent className={listClass}>
            {!def.required && <SelectItem value={NONE}>{t("customFields.none")}</SelectItem>}
            {optionsFor(def, heldOptions(base)).map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.archived ? t("customFields.archivedOption", { option: o.label }) : o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "money": {
      const money = value as MoneyInput;
      const { currency: held } = base as MoneyInput;
      const codes = held && !fields.currencies.codes.includes(held) ? [held, ...fields.currencies.codes] : fields.currencies.codes;
      return (
        <div className="flex gap-2">
          <Input {...p} name={errorKey(def)} data-amount required={def.required} inputMode="decimal" className="tabular-nums" value={money.amount} onChange={(e) => onChange({ ...money, amount: e.target.value })} />
          <Select value={money.currency} onValueChange={(currency) => onChange({ ...money, currency })}>
            <SelectTrigger className="w-24 shrink-0" aria-label={t("customFields.currency", { field: def.label })}><SelectValue /></SelectTrigger>
            <SelectContent className={listClass}>
              {codes.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      );
    }
    case "date":
    case "datetime":
      return <Input {...p} name={errorKey(def)} type={def.type === "date" ? "date" : "datetime-local"} required={def.required} className="tabular-nums" value={value as string} onChange={(e) => onChange(e.target.value)} />;
    default:
      return (
        <Input
          {...p}
          name={def.type === "number" ? errorKey(def) : undefined}
          data-amount={def.type === "number" ? true : undefined}
          required={def.required}
          inputMode={def.type in INPUT_MODE ? INPUT_MODE[def.type as keyof typeof INPUT_MODE] : undefined}
          maxLength={def.type === "text" ? 1_000 : undefined}
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

/** Checkboxes in a group: a label can name only one control, so the wiring differs from FormField. */
function MultiSelect({ def, value, base, error, onChange }: Omit<Props, "fields" | "value"> & { value: string[] }) {
  const id = useId();
  const options = optionsFor(def, heldOptions(base));
  // The service refuses an archived option in any changed list, so name the way out.
  const archived = options.some((o) => o.archived && value.includes(o.value));
  const describedBy = [def.helpText && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={describedBy} className="flex min-w-0 flex-col gap-1">
      <legend className="mb-1 text-sm font-medium">{def.label}</legend>
      <div className="flex max-h-48 flex-col gap-2 overflow-y-auto p-1">
        {options.map((o) => (
          <CheckField
            key={o.value}
            label={o.archived ? t("customFields.archivedOption", { option: o.label }) : o.label}
            checked={value.includes(o.value)}
            onChange={(on) => onChange(on ? [...value, o.value] : value.filter((v) => v !== o.value))}
          />
        ))}
      </div>
      {def.helpText && <p id={`${id}-hint`} className="text-xs text-text-muted">{def.helpText}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-danger">{archived ? t("customFields.archivedOptionError") : error}</p>}
    </fieldset>
  );
}

/** One input per active field, in display order. `base` is the form as editing started; a new record has none. */
export function CustomFieldInputs({ fields, form, base = {}, errors, onChange }: {
  fields: CustomFields;
  form: CustomForm;
  base?: CustomForm;
  errors: Record<string, string>;
  onChange(form: CustomForm): void;
}) {
  return fields.defs.map((d) => (
    <CustomFieldInput
      key={d.key}
      def={d}
      fields={fields}
      value={inputOf(fields, form, d)}
      base={inputOf(fields, base, d)}
      error={errors[errorKey(d)]}
      onChange={(v) => onChange({ ...form, [d.key]: v })}
    />
  ));
}
