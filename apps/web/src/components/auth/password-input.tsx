"use client";
import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Input, cn, focusRing } from "@orbit/ui";

/** The password field of every form, with a button that shows or hides what was typed. */
export function PasswordInput({ id, className, ...props }: Omit<ComponentProps<typeof Input>, "type" | "id"> & { id: string }) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="relative">
      {/* Edge draws an eye of its own. */}
      <Input {...props} id={id} type={shown ? "text" : "password"} className={cn("pr-9 [&::-ms-reveal]:hidden", className)} />
      <button
        type="button"
        aria-pressed={shown}
        aria-controls={id}
        onClick={() => setShown(!shown)}
        className={`orbit-transition absolute inset-y-0 right-0 flex w-8 items-center justify-center rounded-(--radius-sm) text-text-muted hover:text-text ${focusRing}`}
      >
        <Icon aria-hidden className="size-4" />
        {/* Text, not aria-label: a lookup by the label "Password" must find the input only. */}
        <span className="sr-only">{t("auth.showPassword")}</span>
      </button>
    </div>
  );
}
