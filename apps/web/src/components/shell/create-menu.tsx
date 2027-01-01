"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@orbit/ui";
import type { Command } from "./command-registry";

const CREATE = ["company.create", "person.create", "deal.create", "task.create"];

/** The record commands of the "+" menu, in menu order. */
export const createCommands = (commands: Command[]): Command[] => CREATE.flatMap((id) => commands.find((c) => c.id === id) ?? []);

/** "+" in the top bar: the palette's create commands. `commands` are the ones the user may run; without any there is no button. */
export function CreateMenu({ commands, stale }: { commands: Command[]; stale: boolean }) {
  const [open, setOpen] = useState(false);
  const items = createCommands(commands);
  if (!items.length) return null;
  return (
    // Non-modal, as the row menus: an item opens a dialog, which a closing modal menu would lock.
    <DropdownMenu open={open && !stale} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="icon" aria-label={t("shell.create")}>
          <Plus aria-hidden className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => c.perform()}>
            {c.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
