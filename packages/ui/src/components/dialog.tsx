import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn, focusRing } from "../lib/cn";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogOverlay({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return <DialogPrimitive.Overlay className={cn("orbit-overlay fixed inset-0 z-50 bg-text/40", className)} {...props} />;
}

export function DialogContent({ className, children, closeLabel = "Close", ...props }: React.ComponentProps<typeof DialogPrimitive.Content> & { closeLabel?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "orbit-pop fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md scroll-pb-20 overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-(--radius-md) border border-border bg-surface-1 p-6 text-text shadow-lg",
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close aria-label={closeLabel} className={cn("absolute top-3 right-3 rounded-(--radius-sm) p-1 text-text-muted hover:bg-surface-2", focusRing)}>
          <X aria-hidden className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const DialogHeader = ({ className, ...props }: React.ComponentProps<"div">) => <div className={cn("mb-4 flex flex-col gap-1", className)} {...props} />;
/** Stays at the bottom while a long form scrolls; the negative margins cover the content's p-6. */
export const DialogFooter = ({ className, ...props }: React.ComponentProps<"div">) => <div className={cn("sticky -bottom-6 z-10 -mx-6 mt-2 -mb-6 flex justify-end gap-2 bg-surface-1 px-6 pt-4 pb-6", className)} {...props} />;
export const DialogTitle = ({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) => <DialogPrimitive.Title className={cn("text-base font-semibold", className)} {...props} />;
export const DialogDescription = ({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) => <DialogPrimitive.Description className={cn("text-sm text-text-muted", className)} {...props} />;
