"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, FormField, Input } from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { createCustomFields, customFieldErrorKeys, customFieldRefused, unreadableInputs, type CustomFields, type CustomForm } from "@/components/custom-fields/values";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { addPersonAction } from "./actions";
import { hasUnplacedError } from "./company-form";

const EMPTY = { firstName: "", lastName: "", email: "", jobTitle: "" };

/** Minimal new-person dialog with the company preset. */
export function AddPerson({ companyId, companyName, customFields }: { companyId: string; companyName: string; customFields: CustomFields }) {
  const router = useRouter();
  const toast = useToast();
  const addPerson = useOrgAction(addPersonAction);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [custom, setCustom] = useState<CustomForm>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    start(async () => {
      const res = await addPerson({ ...form, companyId, customFields: createCustomFields(customFields, custom) });
      if (res.ok) {
        toast({ title: t("directory.company.personAdded") });
        setOpen(false);
        setForm(EMPTY);
        setCustom({});
        setErrors({});
        router.refresh();
        return;
      }
      setErrors(res.fieldErrors ?? {});
      if (customFieldRefused(res.fieldErrors)) router.refresh();
      const placed = [...Object.keys(form), ...customFieldErrorKeys(customFields)];
      if (res.toast || hasUnplacedError(res.fieldErrors, placed)) toast({ title: res.toast ?? t("errors.invalid"), tone: "danger" });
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
      <DialogContent closeLabel={t("common.close")} className={customFields.defs.length ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : undefined}>
        <DialogHeader>
          <DialogTitle>{t("directory.company.addPerson")}</DialogTitle>
          <DialogDescription>{companyName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormField label={t("directory.field.requiredMark", { field: t("directory.field.firstName") })} error={errors.firstName}>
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
          <CustomFieldInputs fields={customFields} form={custom} errors={errors} onChange={setCustom} />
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
