"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, FormField, Input } from "@orbit/ui";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { FormError } from "./auth-card";
import { PasswordInput } from "./password-input";

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [pending, setPending] = useState(false);
  // Better Auth appends ?error= to the verification callback when the link is bad or expired.
  const [error, setError] = useState<string | null>(params.has("error") ? t("auth.verify.invalid") : null);
  const verified = params.has("verified") && !params.has("error");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error: err } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
      callbackURL: next,
    });
    if (!err) return window.location.assign(next); // full load so server components see the new session
    setPending(false);
    setError(
      err.code === "EMAIL_NOT_VERIFIED"
        ? t("auth.login.unverified")
        : err.code === "INVALID_EMAIL_OR_PASSWORD"
          ? t("auth.login.invalid")
          : t("auth.genericError"),
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {verified && (
        <p role="status" className="text-sm text-success">
          {t("auth.login.verified")}
        </p>
      )}
      <FormField label={t("auth.email")}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
      </FormField>
      <FormField label={t("auth.password")}>
        {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" required />}
      </FormField>
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {t("auth.login.submit")}
      </Button>
      <div className="flex justify-between text-sm">
        <Link href="/reset" className="text-accent-text underline">
          {t("auth.login.forgot")}
        </Link>
        <Link href={next === "/" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`} className="text-accent-text underline">
          {t("auth.login.signupLink")}
        </Link>
      </div>
    </form>
  );
}
