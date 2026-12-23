"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, FormField, Input } from "@orbit/ui";
import { useToast } from "@/components/toaster";
import { addPersonAction } from "./actions";

const EMPTY = { firstName: "", lastName: "", email: "", jobTitle: "" };

/** Minimal new-person dialog with the company preset. */
export function AddPerson({ companyId, companyName }: { companyId: string; companyName: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await addPersonAction({ ...form, companyId });
      if (res.ok) {
        toast({ title: t("directory.company.personAdded") });
        setOpen(false);
        setForm(EMPTY);
        setErrors({});
        router.refresh();
        return;
      }
      setErrors(res.fieldErrors ?? {});
      if (res.toast) toast({ title: res.toast, tone: "danger" });
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <Plus aria-hidden className="size-4" />
          {t("module.add")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("directory.company.addPerson")}</DialogTitle>
          <DialogDescription>{companyName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormField label={t("directory.field.firstName")} error={errors.firstName}>
            {(p) => <Input {...p} value={form.firstName} onChange={(e) => set("firstName")(e.target.value)} required maxLength={200} />}
          </FormField>
          <FormField label={t("directory.field.lastName")} error={errors.lastName}>
            {(p) => <Input {...p} value={form.lastName} onChange={(e) => set("lastName")(e.target.value)} maxLength={200} />}
          </FormField>
          <FormField label={t("directory.field.email")} error={errors.email}>
            {(p) => <Input {...p} type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} />}
          </FormField>
          <FormField label={t("directory.field.jobTitle")} error={errors.jobTitle}>
            {(p) => <Input {...p} value={form.jobTitle} onChange={(e) => set("jobTitle")(e.target.value)} maxLength={200} />}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              {t("directory.company.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
