"use client";

import * as React from "react";
import * as M from "@radix-ui/react-dropdown-menu";
import { cn, highlightItem } from "../lib/cn";

// Radix labels the menu by the trigger id it generated, so an `id` given to the trigger left the menu without a name.
const TriggerId = React.createContext<[string | undefined, (id: string | undefined) => void]>([undefined, () => {}]);

export function DropdownMenu(props: React.ComponentProps<typeof M.Root>) {
  return (
    <TriggerId.Provider value={React.useState<string>()}>
      <M.Root {...props} />
    </TriggerId.Provider>
  );
}
export function DropdownMenuTrigger(props: React.ComponentProps<typeof M.Trigger>) {
  const [, setId] = React.useContext(TriggerId);
  React.useEffect(() => setId(props.id), [props.id, setId]);
  return <M.Trigger {...props} />;
}
export const DropdownMenuGroup = M.Group;
export const DropdownMenuRadioGroup = M.RadioGroup;
/** Shows its children only while the checkbox or radio item around it is on. */
export const DropdownMenuItemIndicator = M.ItemIndicator;

export function DropdownMenuContent({ className, sideOffset = 4, collisionPadding = 8, ...props }: React.ComponentProps<typeof M.Content>) {
  const [triggerId] = React.useContext(TriggerId);
  return (
    <M.Portal>
      <M.Content sideOffset={sideOffset} collisionPadding={collisionPadding} className={cn("orbit-pop z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-40 overflow-y-auto rounded-(--radius-md) border border-border bg-surface-1 p-1 text-text shadow-md", className)} {...(triggerId && { "aria-labelledby": triggerId })} {...props} />
    </M.Portal>
  );
}

const itemClass = `flex h-8 cursor-default select-none items-center gap-2 rounded-(--radius-sm) px-2 text-sm outline-none data-[disabled]:opacity-50 ${highlightItem}`;

export const DropdownMenuItem = ({ className, ...props }: React.ComponentProps<typeof M.Item>) => <M.Item className={cn(itemClass, className)} {...props} />;
export const DropdownMenuRadioItem = ({ className, children, ...props }: React.ComponentProps<typeof M.RadioItem>) => (
  <M.RadioItem className={cn(itemClass, "data-[state=checked]:font-medium", className)} {...props}>
    {children}
  </M.RadioItem>
);
/** Several can be on, so the menu stays open for the next one. */
export const DropdownMenuCheckboxItem = ({ className, onSelect, ...props }: React.ComponentProps<typeof M.CheckboxItem>) => (
  <M.CheckboxItem
    className={cn(itemClass, className)}
    onSelect={(e) => {
      e.preventDefault();
      onSelect?.(e);
    }}
    {...props}
  />
);
export const DropdownMenuLabel = ({ className, ...props }: React.ComponentProps<typeof M.Label>) => <M.Label className={cn("px-2 py-1 text-xs text-text-muted", className)} {...props} />;
export const DropdownMenuSeparator = ({ className, ...props }: React.ComponentProps<typeof M.Separator>) => <M.Separator className={cn("my-1 h-px bg-border", className)} {...props} />;
