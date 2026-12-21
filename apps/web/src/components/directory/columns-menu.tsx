"use client";
import { Check } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@orbit/ui";

/** Optional columns only; the Name column is never listed. State comes from `useColumns` in the page's client view. */
export function ColumnsMenu(props: {
  columns: readonly { key: string; label: string }[];
  visible: ReadonlySet<string>;
  onToggle(key: string): void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary">{t("directory.columns")}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {props.columns.map((c) => (
          <DropdownMenuItem
            key={c.key}
            role="menuitemcheckbox"
            aria-checked={props.visible.has(c.key)}
            onSelect={(e) => {
              e.preventDefault();
              props.onToggle(c.key);
            }}
          >
            <span className="inline-flex size-4 items-center">{props.visible.has(c.key) && <Check aria-hidden className="size-4" />}</span>
            {c.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
