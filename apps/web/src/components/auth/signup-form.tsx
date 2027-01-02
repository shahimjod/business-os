"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, FormField, Input } from "@orbit/ui";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { FormError } from "./auth-card";
import { PasswordInput } from "./password-input";

export function SignupForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  // From an invitation link: the person joins that organization and gets none of their own.
  const inviteToken = /^\/invite\/([\w-]+)$/.exec(next)?.[1];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | undefined>();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    setPasswordError(undefined);
    // orgName, timeZone and inviteToken are extra body fields read by the server's sign-up hook; not in the client's types.
    const body = {
      name: String(f.get("name")),
      email: String(f.get("email")),
      password: String(f.get("password")),
      ...(inviteToken ? { inviteToken } : { orgName: String(f.get("orgName")), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      // The verification link lands on login (no auto sign-in: the password must still be proven).
      callbackURL: next === "/" ? "/login?verified=1" : `/login?verified=1&next=${encodeURIComponent(next)}`,
    };
    const { error: err } = await authClient.signUp.email(body);
    setPending(false);
    if (err?.code?.includes("PASSWORD")) return setPasswordError(t("auth.passwordHint"));
    if (err?.code === "INVITATION_INVALID") return setError(t("auth.invite.invalid"));
    if (err) return setError(t("auth.genericError"));
    // Success and duplicate emails look identical (no account enumeration).
    router.push("/verify");
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <FormField label={t("auth.name")}>{(p) => <Input {...p} name="name" autoComplete="name" required />}</FormField>
      <FormField label={t("auth.email")}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
      </FormField>
      <FormField label={t("auth.password")} hint={passwordError ? undefined : t("auth.passwordHint")} error={passwordError}>
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" minLength={8} required />}
      </FormField>
      {!inviteToken && (
        <FormField label={t("auth.orgName")}>
          {(p) => <Input {...p} name="orgName" autoComplete="organization" required maxLength={100} />}
        </FormField>
      )}
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {t("auth.signup.submit")}
      </Button>
      <p className="text-sm text-text-muted">
        {t("auth.signup.haveAccount")}{" "}
        <Link href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`} className="text-accent-text underline">
          {t("auth.login.link")}
        </Link>
      </p>
    </form>
  );
}
