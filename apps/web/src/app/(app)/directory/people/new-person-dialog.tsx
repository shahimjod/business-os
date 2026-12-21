"use client";
import { useEffect, useState, type FormEvent } from "react";
import { t } from "@orbit/core/i18n";
import {
  Button,
  Combobox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
} from "@orbit/ui";
import { useToast } from "@/components/toaster";
import { createPersonAction, searchCompaniesAction } from "./actions";

type Company = { id: string; name: string };
const EMPTY = { firstName: "", lastName: "", email: "", phone: "", jobTitle: "" };

export function NewPersonDialog(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  presetCompany: Company | null;
  onCreated(): void;
}) {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [companyId, setCompanyId] = useState<string | null>(props.presetCompany?.id ?? null);
  const [companies, setCompanies] = useState<Company[]>(props.presetCompany ? [props.presetCompany] : []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    let live = true;
    // shortcut: first 100 companies, local filter; switch to Combobox server search
    void searchCompaniesAction("").then((rows) => {
      if (!live) return;
      setCompanies((cur) => [...rows, ...cur.filter((c) => !rows.some((r) => r.id === c.id))]);
    });
    return () => {
      live = false;
    };
  }, [props.open]);

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await createPersonAction({ ...f, companyId });
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      if (r.toast) toast({ title: r.toast, tone: "danger" });
      return;
    }
    toast({ title: t("directory.people.created") });
    setF(EMPTY);
    setCompanyId(props.presetCompany?.id ?? null);
    setErrors({});
    props.onOpenChange(false);
    props.onCreated();
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("directory.newPerson")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField label={t("directory.field.firstName")} error={errors.firstName}>
            {(p) => <Input {...p} required value={f.firstName} onChange={set("firstName")} />}
          </FormField>
          <FormField label={t("directory.field.lastName")} error={errors.lastName}>
            {(p) => <Input {...p} value={f.lastName} onChange={set("lastName")} />}
          </FormField>
          <FormField label={t("directory.field.email")} error={errors.email}>
            {(p) => <Input {...p} type="text" inputMode="email" value={f.email} onChange={set("email")} />}
          </FormField>
          <FormField label={t("directory.field.phone")} error={errors.phone}>
            {(p) => <Input {...p} type="tel" value={f.phone} onChange={set("phone")} />}
          </FormField>
          <FormField label={t("directory.field.jobTitle")} error={errors.jobTitle}>
            {(p) => <Input {...p} value={f.jobTitle} onChange={set("jobTitle")} />}
          </FormField>
          <FormField label={t("directory.field.company")} error={errors.companyId}>
            {(p) => (
              <Combobox
                {...p}
                aria-label={t("directory.field.company")}
                options={companies.map((c) => ({ value: c.id, label: c.name }))}
                value={companyId}
                onValueChange={setCompanyId}
                placeholder={t("directory.people.company.none")}
                searchPlaceholder={t("directory.people.company.search")}
                emptyText={t("directory.people.company.empty")}
              />
            )}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => props.onOpenChange(false)}>
              {t("directory.people.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("directory.people.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
