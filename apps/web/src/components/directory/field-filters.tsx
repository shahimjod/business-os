"use client";
import { useId, useState } from "react";
import { t, type MessageKey } from "@orbit/core/i18n";
import type { FieldCondition } from "@orbit/module-directory/service";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, focusRing } from "@orbit/ui";

/** `companyFieldFilters` or `personFieldFilters`, passed by the page: the module's service cannot be imported in the browser. */
export type FieldFilterOptions = { fields: readonly string[]; max: number; maxLength: number };

export const CONDITIONS: Record<FieldCondition, MessageKey> = {
  contains: "directory.filter.contains",
  not_contains: "directory.filter.notContains",
  is: "directory.filter.is",
  starts: "directory.filter.starts",
  empty: "directory.filter.empty",
  not_empty: "directory.filter.notEmpty",
};
export const noValue = (c: FieldCondition) => c === "empty" || c === "not_empty";

type Draft = { condition: FieldCondition; text: string };
type Drafts = Record<string, Draft>;
const fieldOf = (entry: string) => entry.split(":", 1)[0]!;
/** The view's entries were checked by the server: always "field:condition" or "field:condition:value". */
export const readEntry = (entry: string) => {
  const [field, condition, ...rest] = entry.split(":");
  return { field: field!, condition: condition as FieldCondition, text: rest.join(":") };
};
const readDrafts = (entries: readonly string[]): Drafts =>
  Object.fromEntries(entries.map(readEntry).map(({ field, ...draft }) => [field, draft]));

/** One condition per ticked field, applied together with Enter or Apply; `value` holds the applied "field:condition:value" entries. */
export function FieldFilters(props: { options: FieldFilterOptions; value: readonly string[]; onChange(next: string[] | undefined): void }) {
  const { options, value, onChange } = props;
  const id = useId();
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState(() => readDrafts(value));
  const [checked, setChecked] = useState(false); // show what is missing only after Apply
  const [seen, setSeen] = useState(value);
  if (JSON.stringify(seen) !== JSON.stringify(value)) {
    // Apply, Back or a saved view: only the fields whose applied condition changed lose what was typed.
    const next = { ...drafts };
    for (const entry of seen) if (!value.includes(entry)) delete next[fieldOf(entry)];
    setDrafts({ ...next, ...readDrafts(value.filter((entry) => !seen.includes(entry))) });
    setSeen(value);
  }

  const label = (field: string) => t(`directory.field.${field}` as MessageKey);
  const missing = (d: Draft) => !noValue(d.condition) && !d.text.trim();
  const full = Object.keys(drafts).length >= options.max;
  const wanted = search.trim().toLowerCase();
  // A ticked field stays in sight, whatever is searched.
  const shown = options.fields.filter((f) => drafts[f] || label(f).toLowerCase().includes(wanted));

  function toggle(field: string) {
    setChecked(false);
    if (!drafts[field]) return setDrafts({ ...drafts, [field]: { condition: "contains", text: "" } });
    setDrafts(Object.fromEntries(Object.entries(drafts).filter(([f]) => f !== field)));
    const kept = value.filter((entry) => fieldOf(entry) !== field);
    if (kept.length < value.length) onChange(kept.length ? kept : undefined);
  }

  function apply() {
    setChecked(true);
    const ticked = options.fields.flatMap((field) => (drafts[field] ? [{ field, ...drafts[field] }] : []));
    const first = ticked.find(missing);
    if (first) return document.getElementById(`${id}-${first.field}`)?.focus();
    setChecked(false);
    const next = ticked.map((d) => (noValue(d.condition) ? `${d.field}:${d.condition}` : `${d.field}:${d.condition}:${d.text.trim()}`));
    onChange(next.length ? next : undefined);
  }

  function reset() {
    setChecked(false);
    setDrafts({});
    if (value.length) onChange(undefined);
  }

  return (
    <div className="flex flex-col gap-2">
      <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("directory.filter.searchFields")} placeholder={t("directory.filter.searchFields")} />
      <form
        noValidate
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        {shown.map((field) => {
          const draft = drafts[field];
          const name = label(field);
          const set = (change: Partial<Draft>) => setDrafts({ ...drafts, [field]: { ...draft!, ...change } });
          const invalid = !!draft && checked && missing(draft);
          return (
            <div key={field}>
              <label className="flex h-8 items-center gap-2 text-sm">
                <input type="checkbox" checked={!!draft} disabled={!draft && full} onChange={() => toggle(field)} className={`size-4 accent-(--accent) ${focusRing}`} />
                {name}
              </label>
              {draft && (
                <div className="mb-2 flex flex-col gap-2 pl-6">
                  <Select value={draft.condition} onValueChange={(c) => set({ condition: c as FieldCondition })}>
                    <SelectTrigger aria-label={t("directory.filter.conditionFor", { field: name })}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(CONDITIONS).map(([c, key]) => (
                        <SelectItem key={c} value={c}>{t(key)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!noValue(draft.condition) && (
                    <Input
                      id={`${id}-${field}`}
                      value={draft.text}
                      maxLength={options.maxLength}
                      placeholder={field === "country" ? t("directory.filter.countryHint") : undefined}
                      aria-label={t("directory.filter.valueFor", { field: name })}
                      aria-invalid={invalid || undefined}
                      aria-describedby={invalid ? `${id}-${field}-error` : undefined}
                      onChange={(e) => set({ text: e.target.value })}
                    />
                  )}
                  {invalid && <p id={`${id}-${field}-error`} role="alert" className="text-xs text-danger">{t("errors.required")}</p>}
                </div>
              )}
            </div>
          );
        })}
        {!shown.length && <p className="text-sm text-text-muted">{t("directory.filter.noField")}</p>}
        {full && <p className="text-sm text-text-muted">{t("directory.filter.limit", { max: options.max })}</p>}
        <div className="mt-1 flex gap-2">
          <Button type="submit" variant="secondary" className="flex-1">{t("directory.filter.apply")}</Button>
          <Button type="button" variant="ghost" onClick={reset}>{t("directory.filter.reset")}</Button>
        </div>
      </form>
    </div>
  );
}
