import * as React from "react";
import * as M from "@radix-ui/react-dropdown-menu";
import { cn, highlightItem } from "../lib/cn";

export const DropdownMenu = M.Root;
export const DropdownMenuTrigger = M.Trigger;
export const DropdownMenuGroup = M.Group;
export const DropdownMenuRadioGroup = M.RadioGroup;

export function DropdownMenuContent({ className, sideOffset = 4, ...props }: React.ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content sideOffset={sideOffset} className={cn("orbit-pop z-50 min-w-40 rounded-(--radius-md) border border-border bg-surface-1 p-1 text-text shadow-md", className)} {...props} />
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
export const DropdownMenuLabel = ({ className, ...props }: React.ComponentProps<typeof M.Label>) => <M.Label className={cn("px-2 py-1 text-xs text-text-muted", className)} {...props} />;
export const DropdownMenuSeparator = ({ className, ...props }: React.ComponentProps<typeof M.Separator>) => <M.Separator className={cn("my-1 h-px bg-border", className)} {...props} />;
