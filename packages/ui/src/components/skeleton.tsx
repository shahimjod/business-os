import * as React from "react";
import { cn } from "../lib/cn";

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden className={cn("orbit-skeleton h-4 rounded-(--radius-sm) bg-surface-2", className)} {...props} />;
}
