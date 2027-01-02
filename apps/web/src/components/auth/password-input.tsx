"use client";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Input, cn, focusRing } from "@orbit/ui";

/** Runs `hide` at every submit of the form: the next password typed there must not be readable. */
export function hideOnSubmit(form: EventTarget | null | undefined, hide: () => void) {
  form?.addEventListener("submit", hide);
  return () => form?.removeEventListener("submit", hide);
}

/** The password field of every form, with a button that shows or hides what was typed. */
export function PasswordInput({ id, className, ...props }: Omit<ComponentProps<typeof Input>, "type" | "id" | "ref"> & { id: string }) {
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => hideOnSubmit(input.current?.form, () => setShown(false)), []);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="relative">
      {/* Edge draws an eye of its own. No spell check: some browsers send the text of a readable field to a server. */}
      <Input
        {...props}
        ref={input}
        id={id}
        type={shown ? "text" : "password"}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        className={cn("pr-9 [&::-ms-reveal]:hidden", className)}
      />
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
