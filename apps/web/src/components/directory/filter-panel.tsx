"use client";
import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { t, type MessageKey } from "@orbit/core/i18n";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, focusRing } from "@orbit/ui";
import { CustomFilters } from "../custom-fields/custom-filters";
import type { CustomFields } from "../custom-fields/values";
import { FieldFilters, type FieldFilterOptions } from "./field-filters";

type Owner = "any" | "me" | "team";
type Created = "any" | "7d" | "30d" | "year";
export type FilterView = { owner: Owner; created: Created; industry?: string | undefined; archived: boolean; cf?: string[] | undefined; f?: string[] | undefined };

const CREATED: readonly Created[] = ["any", "7d", "30d", "year"];
const ANY = "__any";

function Radios<T extends string>(props: { name: string; legend: string; value: T; options: readonly T[]; label(o: T): string; onChange(v: T): void }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-medium text-text">{props.legend}</legend>
      {props.options.map((o) => (
        <label key={o} className="flex h-8 items-center gap-2 text-sm">
          <input type="radio" name={props.name} checked={props.value === o} onChange={() => props.onChange(o)} className={`size-4 accent-(--accent) ${focusRing}`} />
          {props.label(o)}
        </label>
      ))}
    </fieldset>
  );
}

/** Folded content stays mounted: what was typed is kept. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(true);
  return (
    <div className="flex flex-col gap-3">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className={`flex h-8 items-center justify-between rounded-(--radius-sm) text-sm font-semibold text-text ${focusRing}`}>
        {title}
        <ChevronDown aria-hidden className={`size-4 text-text-muted ${open ? "" : "-rotate-90"}`} />
      </button>
      <div id={id} hidden={!open}>{children}</div>
    </div>
  );
}

/** Controlled spec 5.1 filters; pages push `onChange(next)` to the URL. */
export function FilterPanel<V extends FilterView>(props: {
  view: V;
  /** Owner choices; the page omits "team" when the user's read scope is own. */
  ownerOptions: readonly Owner[];
  /** Industry values; the Industry field is omitted when undefined. */
  industries?: string[];
  /** Field definitions to filter by; omitted or empty shows none. */
  customFields?: CustomFields;
  /** Fields of the "Filter by fields" group; omitted shows none. */
  fieldFilters?: FieldFilterOptions;
  /** Raise it to empty the inputs from outside, as the panel's own Clear does. */
  resetKey?: number;
  onChange(next: V): void;
}) {
  const { view, onChange } = props;
  // Clear remounts the inputs: a refused or unapplied text is not part of the view.
  const [cleared, setCleared] = useState(0);
  const inputsKey = `${cleared}-${props.resetKey ?? 0}`;
  const quick = (
    <div className="flex flex-col gap-4">
      <Radios
        name="owner"
        legend={t("directory.filter.owner")}
        value={view.owner}
        options={props.ownerOptions}
        label={(o) => t(`directory.filter.owner.${o}` as MessageKey)}
        onChange={(owner) => onChange({ ...view, owner })}
      />
      <Radios
        name="created"
        legend={t("directory.filter.created")}
        value={view.created}
        options={CREATED}
        label={(o) => t(`directory.filter.created.${o}` as MessageKey)}
        onChange={(created) => onChange({ ...view, created })}
      />
      {props.industries && (
        <div className="flex flex-col gap-1">
          <span id="filter-industry" className="text-sm font-medium text-text">{t("directory.filter.industry")}</span>
          <Select value={view.industry ?? ANY} onValueChange={(v) => onChange({ ...view, industry: v === ANY ? undefined : v })}>
            <SelectTrigger aria-labelledby="filter-industry">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t("directory.filter.industry.any")}</SelectItem>
              {(view.industry && view.industry !== ANY && !props.industries.includes(view.industry) ? [view.industry, ...props.industries] : props.industries).map((i) => (
                <SelectItem key={i} value={i}>{i}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {props.customFields && <CustomFilters key={inputsKey} fields={props.customFields} value={view.cf ?? []} onChange={(cf) => onChange({ ...view, cf })} />}
      <label className="flex h-8 items-center gap-2 text-sm">
        <input type="checkbox" checked={view.archived} onChange={(e) => onChange({ ...view, archived: e.target.checked })} className={`size-4 accent-(--accent) ${focusRing}`} />
        {t("directory.showArchived")}
      </label>
    </div>
  );
  return (
    // Below lg the panel is in the sheet, which does not scroll by itself; the padding keeps focus rings inside.
    <div className="flex flex-col gap-4 max-lg:-m-1 max-lg:min-h-0 max-lg:overflow-y-auto max-lg:p-1">
      <Group title={t("directory.filter.quick")}>{quick}</Group>
      {props.fieldFilters && (
        <Group title={t("directory.filter.byFields")}>
          <FieldFilters key={inputsKey} options={props.fieldFilters} value={view.f ?? []} onChange={(f) => onChange({ ...view, f })} />
        </Group>
      )}
      <Button variant="ghost" onClick={() => {
          setCleared((n) => n + 1);
          onChange({ ...view, owner: "any", created: "any", industry: undefined, archived: false, cf: undefined, f: undefined });
        }}>
        {t("directory.filter.clear")}
      </Button>
    </div>
  );
}
