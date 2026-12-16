import * as React from "react";
import * as A from "@radix-ui/react-avatar";
import { cn } from "../lib/cn";

export function Avatar({ className, ...props }: React.ComponentProps<typeof A.Root>) {
  return <A.Root className={cn("inline-flex size-8 shrink-0 overflow-hidden rounded-full bg-surface-2", className)} {...props} />;
}
export const AvatarImage = ({ className, ...props }: React.ComponentProps<typeof A.Image>) => <A.Image className={cn("size-full object-cover", className)} {...props} />;
export const AvatarFallback = ({ className, ...props }: React.ComponentProps<typeof A.Fallback>) => (
  <A.Fallback className={cn("flex size-full items-center justify-center text-xs font-medium text-text-muted", className)} {...props} />
);
