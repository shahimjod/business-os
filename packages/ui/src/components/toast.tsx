import * as React from "react";
import * as T from "@radix-ui/react-toast";
import { X } from "lucide-react";
import { cn, focusRing } from "../lib/cn";

export const ToastProvider = T.Provider;
export const ToastAction = T.Action;

export const ToastViewport = ({ className, ...props }: React.ComponentProps<typeof T.Viewport>) => (
  <T.Viewport className={cn("fixed right-4 bottom-4 z-[100] flex w-96 max-w-[calc(100%-2rem)] flex-col gap-2 outline-none", className)} {...props} />
);

export function Toast({ className, tone = "default", ...props }: React.ComponentProps<typeof T.Root> & { tone?: "default" | "danger" }) {
  return (
    <T.Root
      className={cn(
        "orbit-pop flex items-start gap-3 rounded-(--radius-md) border bg-surface-1 p-4 text-text shadow-md",
        tone === "danger" ? "border-danger" : "border-border",
        className,
      )}
      {...props}
    />
  );
}

export const ToastTitle = ({ className, ...props }: React.ComponentProps<typeof T.Title>) => <T.Title className={cn("text-sm font-medium", className)} {...props} />;
export const ToastDescription = ({ className, ...props }: React.ComponentProps<typeof T.Description>) => <T.Description className={cn("text-sm text-text-muted", className)} {...props} />;
export const ToastClose = ({ className, "aria-label": label = "Dismiss", ...props }: React.ComponentProps<typeof T.Close>) => (
  <T.Close aria-label={label} className={cn("ml-auto rounded-(--radius-sm) p-1 text-text-muted hover:bg-surface-2", focusRing, className)} {...props}>
    <X aria-hidden className="size-4" />
  </T.Close>
);
