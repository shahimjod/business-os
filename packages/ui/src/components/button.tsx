import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, focusRing } from "../lib/cn";

export const buttonVariants = cva(
  `orbit-transition inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-(--radius-sm) text-sm font-medium disabled:pointer-events-none disabled:opacity-50 ${focusRing}`,
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg hover:brightness-110",
        secondary: "border border-border-strong bg-surface-1 text-text hover:bg-surface-2",
        ghost: "text-text hover:bg-surface-2",
        danger: "bg-danger text-bg hover:brightness-110",
      },
      size: { default: "h-8 px-3", sm: "h-7 px-2", icon: "size-8" },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

type Base = Omit<React.ComponentProps<"button">, "aria-label"> &
  Pick<VariantProps<typeof buttonVariants>, "variant"> & { asChild?: boolean };

/** Icon-only buttons must carry an accessible name. */
export type ButtonProps =
  | (Base & { size?: "default" | "sm"; "aria-label"?: string })
  | (Base & { size: "icon"; "aria-label": string });

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
