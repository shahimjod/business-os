"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, Combobox, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, type ComboboxOption } from "@orbit/ui";
import { updateOrganizationAction, type OrganizationInput } from "@/app/(app)/settings/organization/actions";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { PageHeader } from "./page-states";

const monthFmt = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });
const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthFmt.format(Date.UTC(2000, i, 1)) }));

export function OrganizationForm({ org, currencies, timeZones, canUpdate }: { org: OrganizationInput; currencies: ComboboxOption[]; timeZones: string[]; canUpdate: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const updateOrganization = useOrgAction(updateOrganizationAction);
  const [form, setForm] = useState(org);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof OrganizationInput>(k: K, v: OrganizationInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const zoneOptions = timeZones.map((z) => ({ value: z, label: z }));
  const ro = !canUpdate;

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await updateOrganization(form);
      setErrors(res.ok ? {} : (res.fieldErrors ?? {}));
      if (res.ok) {
        toast({ title: t("org.saved") });
        router.refresh(); // shell (org switcher) shows the new name
      } else if (res.toast) toast({ title: res.toast, tone: "danger" });
    });
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader title={t("org.title")} subtitle={t("org.subtitle")} />
      {ro && <p role="note" className="text-sm text-text-muted">{t("org.readOnly")}</p>}
      <form onSubmit={submit} className="flex flex-col gap-4 rounded-(--radius-md) border border-border bg-surface-1 p-4" noValidate>
        <FormField label={t("org.name")} error={errors.name}>
          {(p) => <Input {...p} value={form.name} onChange={(e) => set("name", e.target.value)} disabled={ro} required maxLength={100} autoComplete="organization" />}
        </FormField>
        <FormField label={t("org.baseCurrency")} hint={t("org.baseCurrencyHint")} error={errors.baseCurrency}>
          {(p) => (
            <Combobox
              {...p}
              aria-label={t("org.baseCurrency")}
              options={currencies}
              value={form.baseCurrency}
              onValueChange={(v) => v && set("baseCurrency", v)}
              searchPlaceholder={t("org.search")}
              emptyText={t("org.noResults")}
              disabled={ro}
            />
          )}
        </FormField>
        <FormField label={t("org.timeZone")} error={errors.timeZone}>
          {(p) => (
            <Combobox
              {...p}
              aria-label={t("org.timeZone")}
              options={zoneOptions}
              value={form.timeZone}
              onValueChange={(v) => v && set("timeZone", v)}
              searchPlaceholder={t("org.search")}
              emptyText={t("org.noResults")}
              disabled={ro}
            />
          )}
        </FormField>
        <FormField label={t("org.fiscalYearStart")} error={errors.fiscalYearStartMonth}>
          {(p) => (
            <Select value={String(form.fiscalYearStartMonth)} onValueChange={(v) => set("fiscalYearStartMonth", Number(v))} disabled={ro}>
              <SelectTrigger {...p}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        {canUpdate && (
          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>{t("org.save")}</Button>
          </div>
        )}
      </form>
    </div>
  );
}
