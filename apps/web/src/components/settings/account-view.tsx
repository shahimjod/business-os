"use client";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, FormField, Input } from "@orbit/ui";
import { t } from "@orbit/core/i18n";
import { PasswordInput } from "@/components/auth/password-input";
import { useToast } from "@/components/toaster";
import { authClient } from "@/lib/auth-client";
import { SHOWN_USER_HEADER } from "@/lib/shown-user";
import { PageHeader } from "./page-states";

export type DeviceRow = { id: string; name: string; ip: string | null; since: string; current: boolean };

const shownUser = (userId: string) => ({ headers: { [SHOWN_USER_HEADER]: userId } });
const failed = (code?: string) => t(code === "USER_SWITCHED" ? "account.userSwitched" : "account.failed");

const card = "flex flex-col gap-4 rounded-(--radius-md) border border-border bg-surface-1 p-4";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={card}>
      <h2 id={id} tabIndex={-1} className="text-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}

/** All three call Better Auth from the browser, not through an action: its limit on attempts only counts requests. */
export function AccountView({ userId, name, email, devices }: { userId: string; name: string; email: string; devices: DeviceRow[] }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader title={t("account.title")} subtitle={t("account.subtitle")} />
      <NameForm userId={userId} name={name} email={email} />
      <PasswordForm userId={userId} email={email} />
      <Devices userId={userId} devices={devices} />
    </div>
  );
}

function NameForm({ userId, name, email }: { userId: string; name: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const { error: err } = await authClient.updateUser({ name: value, fetchOptions: shownUser(userId) });
      setError(err ? err.code === "INVALID_NAME" ? t("account.nameInvalid") : failed(err.code) : undefined);
      if (err) return;
      toast({ title: t("account.nameSaved") });
      router.refresh(); // the account menu and lists show the new name
    });
  };
  return (
    <Section id="account-profile" title={t("account.profile")}>
      <form onSubmit={submit} className="flex flex-col items-start gap-4" noValidate>
        <p className="text-sm text-text-muted">{email}</p>
        <div className="w-full">
          <FormField label={t("auth.name")} error={error}>
            {(p) => <Input {...p} value={value} onChange={(e) => setValue(e.target.value)} required maxLength={100} autoComplete="name" />}
          </FormField>
        </div>
        <Button type="submit" disabled={pending}>{t("common.save")}</Button>
      </form>
    </Section>
  );
}

function PasswordForm({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const [errors, setErrors] = useState<{ current?: string; next?: string }>({});
  const [pending, start] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    start(async () => {
      const { error } = await authClient.changePassword({
        currentPassword: String(f.get("current")),
        newPassword: String(f.get("next")),
        revokeOtherSessions: true,
        fetchOptions: shownUser(userId),
      });
      if (error) {
        if (error.code === "INVALID_PASSWORD") setErrors({ current: t("account.password.wrong") });
        else setErrors({ next: error.code?.startsWith("PASSWORD_TOO") ? t("auth.passwordHint") : failed(error.code) });
        return;
      }
      setErrors({});
      form.reset();
      toast({ title: t("account.password.saved") });
      router.refresh();
    });
  };
  return (
    <Section id="account-password" title={t("account.password")}>
      <form onSubmit={submit} className="flex flex-col items-start gap-4" noValidate>
        {/* For password managers: which account the new password belongs to. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        <p className="text-sm text-text-muted">{t("account.password.hint")}</p>
        <div className="flex w-full flex-col gap-4">
          <FormField label={t("account.password.current")} error={errors.current}>
            {(p) => <PasswordInput {...p} name="current" autoComplete="current-password" required />}
          </FormField>
          <FormField label={t("auth.newPassword")} hint={t("auth.passwordHint")} error={errors.next}>
            {(p) => <PasswordInput {...p} name="next" autoComplete="new-password" minLength={8} required />}
          </FormField>
        </div>
        <Button type="submit" disabled={pending}>{t("account.password")}</Button>
      </form>
    </Section>
  );
}

function Devices({ userId, devices }: { userId: string; devices: DeviceRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const signOutOthers = () =>
    start(async () => {
      const { error } = await authClient.revokeOtherSessions({ fetchOptions: shownUser(userId) });
      toast(error ? { title: failed(error.code), tone: "danger" } : { title: t("account.devices.signedOut") });
      if (error) return;
      document.getElementById("account-devices")?.focus(); // the button disappears
      router.refresh();
    });
  return (
    <Section id="account-devices" title={t("account.devices")}>
      <ul className="divide-y divide-border">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <span>{d.name}</span>
            {d.current && <Badge tone="accent">{t("account.device.current")}</Badge>}
            <span className="ml-auto text-text-muted">{[d.ip, t("account.device.since", { when: d.since })].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
      </ul>
      {devices.some((d) => !d.current) ? (
        <div>
          <Button variant="secondary" disabled={pending} onClick={signOutOthers}>{t("account.devices.signOutOthers")}</Button>
        </div>
      ) : (
        <p className="text-sm text-text-muted">{t("account.devices.onlyThis")}</p>
      )}
    </Section>
  );
}
