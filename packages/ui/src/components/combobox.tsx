"use client";
import * as React from "react";
import { Command } from "cmdk";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn, focusRing } from "../lib/cn";

/** `action`: an entry that does something (create) instead of naming a record; for server-search lists. */
export type ComboboxOption = { value: string; label: string; action?: true };

type SearchResult = ComboboxOption[] | "error";

/** Debounced server search; the returned cancel also discards a late answer, so only the latest query publishes. */
export function searchLater(run: () => Promise<ComboboxOption[]>, publish: (o: SearchResult) => void, delayMs = 200) {
  let live = true;
  const timer = setTimeout(() => {
    run().then((o) => live && publish(o), () => live && publish("error"));
  }, delayMs);
  return () => {
    live = false;
    clearTimeout(timer);
  };
}

/** Server-search list: the results, plus the chosen option while nothing is typed so it can still be seen and cleared. */
export function listedOptions(results: ComboboxOption[] | null, chosen: ComboboxOption | undefined, query: string) {
  const found = results ?? [];
  return !query && chosen && !found.some((o) => o.value === chosen.value) ? [chosen, ...found] : found;
}

/** What selecting a row does: the new choice, null to clear it, or undefined to change nothing. */
export function pickResult(o: ComboboxOption, value: string | null, { open, loading }: { open: boolean; loading: boolean }) {
  // A second Enter can still reach the list while the popover closes.
  if (!open) return undefined;
  if (o.value !== value) return o;
  // Without an answer (loading or failed) the chosen row is the only one, so Enter lands on it by accident.
  return loading ? undefined : null;
}

export type ComboboxProps = {
  /** With onSearch: only the options the caller already knows (the chosen one), used to label the value. */
  options: ComboboxOption[];
  value: string | null;
  /** The second argument is the picked option; keep it when using onSearch, its label is not in any later page. */
  onValueChange: (value: string | null, option: ComboboxOption | null) => void;
  /** Server search: called with the typed text, and local filtering is off. */
  onSearch?: (query: string) => Promise<ComboboxOption[]>;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Server search status lines. */
  loadingText?: string;
  errorText?: string;
  /** Field name; the selected label is appended so assistive tech hears both. Match the visible label. */
  "aria-label": string;
  /** FormField wiring (spread FieldControlProps here). */
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  className?: string;
  disabled?: boolean;
};

export function ComboboxItems({ options, value, onSelect }: { options: ComboboxOption[]; value: string | null; onSelect: (o: ComboboxOption) => void }) {
  return (
    <>
      {/* cmdk selects the first entry by itself. Before an action this takes that, so Enter alone does nothing. */}
      {options[0]?.action && <Command.Item value="__none" aria-hidden className="hidden" />}
      {options.map((o) => (
        <Command.Item
          key={o.value}
          value={o.value}
          keywords={[o.label]}
          aria-checked={o.value === value}
          onSelect={() => onSelect(o)}
          className="flex h-8 cursor-default items-center justify-between rounded-(--radius-sm) px-2 text-sm data-[selected=true]:bg-surface-2 data-[selected=true]:shadow-[inset_3px_0_0_var(--focus-ring)]"
        >
          {o.label}
          {o.value === value && <Check aria-hidden className="size-4" />}
        </Command.Item>
      ))}
    </>
  );
}

export function Combobox({
  options, value, onValueChange, placeholder = "Select…", searchPlaceholder = "Search…", emptyText = "No results",
  loadingText = "Loading…", errorText = "Something went wrong. Please try again.",
  onSearch, className, disabled, id, "aria-label": ariaLabel, "aria-describedby": describedBy, "aria-invalid": invalid,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchResult | null>(null);
  const found = results === "error" ? null : results;
  const selected = options.find((o) => o.value === value) ?? found?.find((o) => o.value === value);
  const remote = !!onSearch;
  const loading = remote && results === null;
  const failed = remote && results === "error";
  // Callers pass inline functions; a new identity must not restart the search.
  const searchRef = React.useRef(onSearch);
  React.useEffect(() => void (searchRef.current = onSearch));
  React.useEffect(() => {
    if (!open || !remote) return;
    return searchLater(() => searchRef.current!(query), setResults);
  }, [open, query, remote]);
  const listed = remote ? listedOptions(found, selected, query) : options;
  const toggle = (next: boolean) => {
    setOpen(next);
    // Reset on the way in, so the list does not collapse under the closing animation.
    if (next) {
      setQuery("");
      setResults(null);
    }
  };
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-label={selected ? `${ariaLabel}: ${selected.label}` : ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        disabled={disabled}
        className={cn(
          `orbit-transition flex h-8 w-full items-center justify-between gap-2 rounded-(--radius-sm) border border-border-strong bg-surface-1 px-3 text-sm disabled:opacity-50 aria-[invalid=true]:border-danger ${focusRing}`,
          !selected && "text-text-muted",
          className,
        )}
      >
        {selected?.label ?? placeholder}
        <ChevronDown aria-hidden className="size-4 text-text-muted" />
      </PopoverTrigger>
      <PopoverContent className="flex w-(--radix-popover-trigger-width) flex-col p-1">
        <Command shouldFilter={!remote} className="flex min-h-0 flex-col">
          <Command.Input
            {...(remote && {
              value: query,
              // Old results are dropped at once, so Enter cannot pick an answer to an earlier query.
              onValueChange: (q: string) => {
                setQuery(q);
                setResults(null);
              },
            })}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className={`mb-1 h-8 w-full rounded-(--radius-sm) border border-border-strong bg-surface-1 px-2 text-sm ${focusRing}`}
          />
          {/* Outside the listbox and always mounted, so screen readers hear each change. */}
          <div role="status" className="text-sm text-text-muted">
            {loading ? (
              <p className="px-2 py-2">{loadingText}</p>
            ) : failed ? (
              <p className="px-2 py-2">{errorText}</p>
            ) : (
              <Command.Empty className="px-2 py-2">{emptyText}</Command.Empty>
            )}
          </div>
          <Command.List className="max-h-60 min-h-0 overflow-y-auto">
            <ComboboxItems
              options={listed}
              value={value}
              onSelect={(o) => {
                const next = pickResult(o, value, { open, loading: loading || failed });
                if (next === undefined) return;
                onValueChange(next?.value ?? null, next);
                toggle(false);
              }}
            />
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
