import * as React from "react";
import * as T from "@radix-ui/react-tabs";
import { cn, focusRing } from "../lib/cn";

export const Tabs = T.Root;
export const TabsList = ({ className, ...props }: React.ComponentProps<typeof T.List>) => <T.List className={cn("flex gap-1 border-b border-border", className)} {...props} />;
export const TabsTrigger = ({ className, ...props }: React.ComponentProps<typeof T.Trigger>) => (
  <T.Trigger
    className={cn(`orbit-transition -mb-px h-8 border-b-2 border-transparent px-3 text-sm text-text-muted hover:text-text data-[state=active]:border-accent data-[state=active]:text-text ${focusRing}`, className)}
    {...props}
  />
);
export const TabsContent = ({ className, ...props }: React.ComponentProps<typeof T.Content>) => <T.Content className={cn(`pt-4 ${focusRing}`, className)} {...props} />;
