"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { t, type MessageKey } from "@orbit/core/i18n";
import { Badge, focusRing } from "@orbit/ui";
import { textFilterText, type TextFilterType } from "../custom-fields/filters";
import { optionsFor, type CustomFields } from "../custom-fields/values";
import { CONDITIONS, noValue, readEntry } from "./field-filters";
import type { FilterView } from "./filter-panel";

export type FilterChip = { key: string; text: string; removeLabel?: string; onRemove(): void };

const pair = (field: string, value: string) => t("directory.filter.chip", { field, value });
const without = (list: readonly string[] | undefined, entry: string) => {
  const kept = (list ?? []).filter((e) => e !== entry);
  return kept.length ? kept : undefined;
};

/** A "key:value" entry in the words of its field. */
function customText({ defs }: CustomFields, entry: string): string {
  const at = entry.indexOf(":");
  const value = entry.slice(at + 1);
  const def = defs.find((d) => d.key === entry.slice(0, at));
  if (!def) return entry;
  if (def.type === "boolean") return pair(def.label, t(value === "true" ? "customFields.filter.yes" : "customFields.filter.no"));
  if (def.type === "select" || def.type === "multi_select") return pair(def.label, optionsFor(def, [value]).find((o) => o.value === value)?.label ?? value);
  const { text, currency } = textFilterText(def.type as TextFilterType, value);
  return pair(def.label, `${currency} ${text}`.trim());
}

let pressed = false;
function watchPointer(changed: () => void) {
  const set = (next: boolean) => {
    pressed = next;
    changed();
  };
  const down = () => set(true);
  // After the click that belongs to this press.
  const up = () => setTimeout(() => set(false));
  const events = [["pointerdown", down], ["pointerup", up], ["pointercancel", up], ["dragend", up]] as const;
  for (const [name, run] of events) document.addEventListener(name, run, true);
  return () => {
    for (const [name, run] of events) document.removeEventListener(name, run, true);
    pressed = false;
  };
}

/** The active filters above a list, each with a button that removes it. `extra`: filters the panel does not know. */
export function FilterChips<V extends FilterView>(props: { view: V; customFields: CustomFields; extra?: FilterChip[]; onChange(next: V): void }) {
  const { view, onChange } = props;
  const group = useRef<HTMLDivElement>(null);
  // Pressing the mouse leaves a filter input, which applies it. A chip that appeared then would move the list away from under the click.
  const held = useSyncExternalStore(watchPointer, () => pressed, () => false);
  const [shown, setShown] = useState(view);
  if (!held && shown !== view) setShown(view);
  const chips: FilterChip[] = [...(props.extra ?? [])];
  const add = (key: string, text: string, change: Partial<FilterView>) => chips.push({ key, text, onRemove: () => onChange({ ...view, ...change }) });
  if (shown.owner !== "any") add("owner", pair(t("directory.filter.owner"), t(`directory.filter.owner.${shown.owner}`)), { owner: "any" });
  if (shown.created !== "any") add("created", pair(t("directory.filter.created"), t(`directory.filter.created.${shown.created}`)), { created: "any" });
  if (shown.industry) add("industry", pair(t("directory.filter.industry"), shown.industry), { industry: undefined });
  for (const entry of shown.cf ?? []) add(`cf-${entry}`, customText(props.customFields, entry), { cf: without(view.cf, entry) });
  for (const entry of shown.f ?? []) {
    const { field, condition, text } = readEntry(entry);
    const words = { field: t(`directory.field.${field}` as MessageKey), condition: t(CONDITIONS[condition]) };
    add(`f-${entry}`, noValue(condition) ? t("directory.filter.chipEmpty", words) : t("directory.filter.chipValue", { ...words, value: text }), { f: without(view.f, entry) });
  }
  if (shown.archived) add("archived", t("directory.showArchived"), { archived: false });

  return (
    // Always there: it takes the focus of a removed chip, also of the last one.
    <div ref={group} role="group" tabIndex={-1} aria-label={t("directory.filter.active")} className={`flex flex-wrap gap-2 outline-none ${chips.length ? "mb-3" : ""}`}>
      {chips.map((c) => (
        <Badge key={c.key} className="max-w-full gap-1 pr-0.5">
          <span title={c.text} className="truncate">{c.text}</span>
          <button
            type="button"
            aria-label={c.removeLabel ?? t("directory.filter.removeChip", { filter: c.text })}
            onClick={() => {
              group.current?.focus();
              c.onRemove();
            }}
            className={`inline-flex size-6 shrink-0 items-center justify-center rounded-(--radius-sm) print:hidden ${focusRing}`}
          >
            <X aria-hidden className="size-3" />
          </button>
        </Badge>
      ))}
    </div>
  );
}
