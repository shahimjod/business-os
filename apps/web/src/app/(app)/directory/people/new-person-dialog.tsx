"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import {
  Button,
  Combobox,
  type ComboboxOption,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
} from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { createCustomFields, customFieldErrorKeys, customFieldRefused, unreadableInputs, type CustomFields, type CustomForm } from "@/components/custom-fields/values";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { hasUnplacedError } from "../companies/[id]/company-form";
import { createPersonAction, searchCompaniesAction } from "./actions";

const EMPTY = { firstName: "", lastName: "", email: "", phone: "", jobTitle: "" };

export function NewPersonDialog(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  presetCompany: { id: string; name: string } | null;
  customFields: CustomFields;
  onCreated(): void;
}) {
  const router = useRouter();
  const toast = useToast();
  const createPerson = useOrgAction(createPersonAction);
  const [f, setF] = useState(EMPTY);
  const preset = props.presetCompany ? { value: props.presetCompany.id, label: props.presetCompany.name } : null;
  const [company, setCompany] = useState<ComboboxOption | null>(preset);
  const [custom, setCustom] = useState<CustomForm>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    setBusy(true);
    const r = await createPerson({ ...f, companyId: company?.value ?? null, customFields: createCustomFields(props.customFields, custom) });
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      if (customFieldRefused(r.fieldErrors)) router.refresh();
      const placed = [...Object.keys(f), "companyId", ...customFieldErrorKeys(props.customFields)];
      if (r.toast || hasUnplacedError(r.fieldErrors, placed)) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      return;
    }
    toast({ title: t("directory.people.created") });
    setF(EMPTY);
    setCompany(preset);
    setCustom({});
    setErrors({});
    props.onOpenChange(false);
    props.onCreated();
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent closeLabel={t("common.close")} className={props.customFields.defs.length ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : undefined}>
        <DialogHeader>
          <DialogTitle>{t("directory.newPerson")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField label={t("directory.field.requiredMark", { field: t("directory.field.firstName") })} error={errors.firstName}>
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
                options={company ? [company] : []}
                value={company?.value ?? null}
                onValueChange={(_, o) => setCompany(o)}
                onSearch={searchCompaniesAction}
                loadingText={t("common.loading")}
                errorText={t("auth.genericError")}
                placeholder={t("directory.people.company.none")}
                searchPlaceholder={t("directory.people.company.search")}
                emptyText={t("directory.people.company.empty")}
              />
            )}
          </FormField>
          <CustomFieldInputs fields={props.customFields} form={custom} errors={errors} onChange={setCustom} />
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => props.onOpenChange(false)}>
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
