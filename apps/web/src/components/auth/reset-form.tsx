"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, FormField, Input } from "@orbit/ui";
import { authClient } from "@/lib/auth-client";
import { AuthCard, FormError } from "./auth-card";
import { PasswordInput } from "./password-input";

export function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const [state, setState] = useState<"idle" | "pending" | "done">("idle");
  const [error, setError] = useState<string | null>(params.has("error") ? t("auth.reset.invalid") : null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("pending");
    setError(null);
    const { error: err } = token
      ? await authClient.resetPassword({ newPassword: String(f.get("password")), token })
      : await authClient.requestPasswordReset({ email: String(f.get("email")), redirectTo: "/reset" });
    if (err && token) {
      setState("idle");
      return setError(err.code?.includes("PASSWORD") ? t("auth.passwordHint") : t("auth.reset.invalid"));
    }
    setState("done"); // request: always the same message, whether or not the account exists
  }

  if (state === "done") {
    return (
      <AuthCard title={t("auth.reset.title")} subtitle={token ? t("auth.reset.done") : t("auth.reset.sent")}>
        <Link href="/login" className="text-sm text-accent-text underline">
          {t("auth.login.link")}
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={token ? t("auth.reset.choose") : t("auth.reset.title")} subtitle={token ? undefined : t("auth.reset.requestBody")}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {token ? (
          <FormField label={t("auth.newPassword")} hint={t("auth.passwordHint")}>
            {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" minLength={8} required />}
          </FormField>
        ) : (
          <FormField label={t("auth.email")}>
            {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
          </FormField>
        )}
        <FormError message={error} />
        <Button type="submit" disabled={state === "pending"}>
          {token ? t("auth.reset.submit") : t("auth.reset.request")}
        </Button>
      </form>
    </AuthCard>
  );
}
