"use client";
import * as React from "react";
import { Command } from "cmdk";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn, focusRing } from "../lib/cn";

export type ComboboxOption = { value: string; label: string };

export type ComboboxProps = {
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  "aria-label": string;
  className?: string;
  disabled?: boolean;
};

export function Combobox({ options, value, onValueChange, placeholder = "Select…", searchPlaceholder = "Search…", emptyText = "No results", className, disabled, ...rest }: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        role="combobox"
        aria-expanded={open}
        aria-label={rest["aria-label"]}
        disabled={disabled}
        className={cn(
          `orbit-transition flex h-8 w-full items-center justify-between gap-2 rounded-(--radius-sm) border border-border bg-surface-1 px-3 text-sm disabled:opacity-50 ${focusRing}`,
          !selected && "text-text-muted",
          className,
        )}
      >
        {selected?.label ?? placeholder}
        <ChevronDown aria-hidden className="size-4 text-text-muted" />
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-1">
        <Command>
          <Command.Input
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className={`mb-1 h-8 w-full rounded-(--radius-sm) border border-border bg-surface-1 px-2 text-sm ${focusRing}`}
          />
          <Command.List>
            <Command.Empty className="px-2 py-2 text-sm text-text-muted">{emptyText}</Command.Empty>
            {options.map((o) => (
              <Command.Item
                key={o.value}
                value={o.label}
                onSelect={() => {
                  onValueChange(o.value === value ? null : o.value);
                  setOpen(false);
                }}
                className="flex h-8 cursor-default items-center justify-between rounded-(--radius-sm) px-2 text-sm data-[selected=true]:bg-surface-2"
              >
                {o.label}
                {o.value === value && <Check aria-hidden className="size-4" />}
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
