"use client";
import { useId, useState } from "react";
import { CUSTOM_FILTERS_MAX } from "@orbit/core/custom-fields/limits";
import { t } from "@orbit/core/i18n";
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@orbit/ui";
import { textFilterText, textFilterValue, withFilter, type TextFilterType } from "./filters";
import { optionsFor, unreadableInputs, type CustomFieldDef, type CustomFields } from "./values";

const ANY = "__any";
const TYPES = new Set(["select", "multi_select", "boolean", "date", "number", "money"]);
export const canFilter = (def: CustomFieldDef) => TYPES.has(def.type);

type ControlProps = { def: CustomFieldDef; value: string | undefined; disabled: boolean; onChange(value: string | undefined): void };

/** One equality filter per field; `value` holds the active "key:value" entries. */
export function CustomFilters(props: { fields: CustomFields; value: readonly string[]; onChange(next: string[] | undefined): void }) {
  const { fields, value } = props;
  const defs = fields.defs.filter(canFilter);
  if (!defs.length) return null;
  return (
    <>
      {defs.map((def) => {
        const current = value.find((e) => e.startsWith(`${def.key}:`))?.slice(def.key.length + 1);
        const control: ControlProps = {
          def,
          value: current,
          disabled: current === undefined && value.length >= CUSTOM_FILTERS_MAX,
          onChange: (v) => {
            if (v !== current) props.onChange(withFilter(value, def.key, v));
          },
        };
        return def.type === "select" || def.type === "multi_select" || def.type === "boolean" ? (
          <ChoiceFilter key={def.key} {...control} />
        ) : (
          <TextFilter key={def.key} {...control} currencies={fields.currencies} />
        );
      })}
      {value.length >= CUSTOM_FILTERS_MAX && <p className="text-sm text-text-muted">{t("customFields.filter.limit", { max: CUSTOM_FILTERS_MAX })}</p>}
    </>
  );
}

function ChoiceFilter({ def, value, disabled, onChange }: ControlProps) {
  const id = useId();
  const options =
    def.type === "boolean"
      ? [{ value: "true", label: t("customFields.filter.yes") }, { value: "false", label: t("customFields.filter.no") }]
      : optionsFor(def, value ? [value] : []).map((o) => ({ value: o.value, label: o.archived ? t("customFields.archivedOption", { option: o.label }) : o.label }));
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className="text-sm font-medium text-text">{def.label}</span>
      <Select value={value ?? ANY} disabled={disabled} onValueChange={(v) => onChange(v === ANY ? undefined : v)}>
        <SelectTrigger aria-labelledby={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{t("customFields.filter.any")}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Applies on Enter and on leaving the input, never per keystroke: a half-typed year is a valid date. */
function TextFilter({ def, value, disabled, onChange, currencies }: ControlProps & { currencies: CustomFields["currencies"] }) {
  const id = useId();
  const type = def.type as TextFilterType;
  const read = () => {
    const stored = textFilterText(type, value);
    return { text: stored.text, currency: stored.currency || (currencies.base ?? currencies.codes[0] ?? "") };
  };
  const [draft, setDraft] = useState(read);
  const [error, setError] = useState<string>();
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(read());
    setError(undefined);
  }

  function apply(form: HTMLFormElement | null, currency = draft.currency) {
    if (!form) return;
    // The browser reports a half-typed date as "", which would silently remove the filter.
    const unreadable = unreadableInputs(form);
    if (unreadable) return setError(unreadable[def.key]);
    const r = textFilterValue(type, draft.text, currency);
    if ("error" in r) return setError(r.error);
    setError(undefined);
    onChange(r.value);
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        apply(e.currentTarget);
      }}
    >
      <label htmlFor={id} className="text-sm font-medium text-text">{def.label}</label>
      <div className="flex gap-2">
        <Input
          id={id}
          name={def.key}
          type={type === "date" ? "date" : "text"}
          inputMode={type === "date" ? undefined : "decimal"}
          className="min-w-0 flex-1"
          value={draft.text}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          onBlur={(e) => apply(e.currentTarget.form)}
        />
        {type === "money" && (
          <Select
            value={draft.currency}
            disabled={disabled}
            onValueChange={(currency) => {
              setDraft({ ...draft, currency });
              if (draft.text.trim()) apply(document.getElementById(id)?.closest("form") ?? null, currency);
            }}
          >
            <SelectTrigger className="w-24 shrink-0" aria-label={t("customFields.currency", { field: def.label })}><SelectValue /></SelectTrigger>
            <SelectContent>
              {[...new Set([...currencies.codes, ...(draft.currency ? [draft.currency] : [])])].map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-danger">{error}</p>}
    </form>
  );
}
