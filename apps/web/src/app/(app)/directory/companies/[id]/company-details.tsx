"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, FormField, Input } from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { CustomFieldValues } from "@/components/custom-fields/custom-field-value";
import type { RecordCustomFields } from "@/components/custom-fields/load";
import { adoptNewFields, customFieldErrorKeys, diffCustomFields, unreadableInputs } from "@/components/custom-fields/values";
import type { MemberOption } from "@/components/directory/members";
import { OwnerSelect } from "@/components/directory/owner-select";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { saveCompanyAction } from "./actions";
import { diffCompany, hasUnplacedError, type CompanyForm } from "./company-form";

type Props = {
  id: string;
  initial: CompanyForm;
  custom: RecordCustomFields;
  ownerId: string;
  ownerName: string | null;
  ownerOptions: MemberOption[];
  canEdit: boolean;
  /** The update scope lets this user hand the record to someone else; the service still decides per owner. */
  canAssign: boolean;
};

const FIELDS = ["domain", "website", "phone", "industry"] as const;
const ADDRESS = ["line1", "line2", "city", "region", "postalCode", "country"] as const;
const ADDRESS_LABEL = {
  line1: "directory.field.addressLine1",
  line2: "directory.field.addressLine2",
  city: "directory.field.city",
  region: "directory.field.region",
  postalCode: "directory.field.postalCode",
  country: "directory.field.country",
} as const;

export function CompanyDetails({ id, initial, custom, ownerId, ownerName, ownerOptions, canEdit, canAssign }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  // What the form was opened with (or last saved): a later server refresh must not make untouched fields look edited.
  const [base, setBase] = useState(initial);
  const [form, setForm] = useState(initial);
  // Custom fields follow the same rule, per field.
  const [customBase, setCustomBase] = useState(custom.form);
  const [customForm, setCustomForm] = useState(custom.form);
  // A field restored while the form is open. Set during render, so it is never shown blank.
  const adoptedBase = adoptNewFields(custom.form, customBase);
  if (adoptedBase !== customBase) setCustomBase(adoptedBase);
  const adoptedForm = adoptNewFields(custom.form, customForm);
  if (adoptedForm !== customForm) setCustomForm(adoptedForm);
  // null = untouched: follows the server value, so a teammate's owner change is not reverted on Save.
  const [ownerChoice, setOwnerChoice] = useState<string | null>(null);
  const owner = ownerChoice ?? ownerId;
  const saveCompany = useOrgAction(saveCompanyAction);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof CompanyForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const cancel = () => {
    setErrors({});
    setEditing(false);
  };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    const changes = diffCompany(base, form);
    const customChanges = diffCustomFields(custom.fields, customBase, customForm);
    if (Object.keys(customChanges).length) changes.customFields = customChanges;
    const newOwner = ownerChoice && ownerChoice !== ownerId ? ownerChoice : undefined;
    if (!Object.keys(changes).length && !newOwner) return setEditing(false);
    start(async () => {
      const res = await saveCompany(id, changes, newOwner);
      if (res.saved) {
        setBase(form);
        setCustomBase(customForm);
      }
      // Also after a failure: it may follow a partial save, or a field archived since the form opened. What the user typed stays.
      if (res.ok || !res.orgSwitched) router.refresh();
      if (res.ok) {
        toast({ title: t("directory.company.saved") });
        setEditing(false);
        setErrors({});
        return;
      }
      setErrors(res.fieldErrors ?? {});
      const placed = ["name", ...FIELDS, "address", ...(canAssign ? ["ownerId"] : []), ...customFieldErrorKeys(custom.fields)];
      if (res.toast || hasUnplacedError(res.fieldErrors, placed)) toast({ title: res.toast ?? t("errors.invalid"), tone: "danger" });
    });
  }

  const header = (
    <div className="flex h-11 items-center justify-between px-4">
      <h2 className="text-sm font-medium">{t("directory.company.details")}</h2>
      {canEdit && !editing && (
        <Button variant="secondary" size="sm" onClick={() => {
            setBase(initial);
            setForm(initial);
            setCustomBase(custom.form);
            setCustomForm(custom.form);
            setOwnerChoice(null);
            setErrors({});
            setEditing(true);
          }}>
          <Pencil aria-hidden className="size-4" />
          {t("directory.company.edit")}
        </Button>
      )}
    </div>
  );

  if (!editing) {
    const rows: [string, string | null][] = [
      [t("directory.field.name"), initial.name],
      [t("directory.field.domain"), initial.domain],
      [t("directory.field.website"), initial.website],
      [t("directory.field.phone"), initial.phone],
      [t("directory.field.industry"), initial.industry],
      [t("directory.field.owner"), ownerName],
      ...ADDRESS.map((k): [string, string | null] => [t(ADDRESS_LABEL[k]), initial[k]]),
    ];
    return (
      <>
        {header}
        <dl className="grid gap-x-6 gap-y-3 px-4 pb-4 text-sm sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-text-muted">{label}</dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
        </dl>
        <CustomFieldValues custom={custom} className="px-4 pb-4" />
      </>
    );
  }

  return (
    <>
      {header}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4 px-4 pb-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t("directory.field.name")} error={errors.name}>
            {(p) => <Input {...p} value={form.name} onChange={(e) => set("name")(e.target.value)} required maxLength={200} />}
          </FormField>
          {FIELDS.map((k) => (
            <FormField key={k} label={t(`directory.field.${k}`)} error={errors[k]}>
              {(p) => <Input {...p} value={form[k]} onChange={(e) => set(k)(e.target.value)} />}
            </FormField>
          ))}
          {canAssign ? (
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t("directory.field.owner")}</span>
              <OwnerSelect options={ownerOptions} value={owner} onChange={(v) => v && setOwnerChoice(v)} label={t("directory.field.owner")} error={errors.ownerId} />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t("directory.field.owner")}</span>
              <p className="text-sm">{ownerName ?? "—"}</p>
            </div>
          )}
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2 text-sm font-medium">{t("directory.field.address")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {ADDRESS.map((k) => (
              <FormField key={k} label={t(ADDRESS_LABEL[k])} error={k === "line1" ? errors.address : undefined}>
                {(p) => <Input {...p} value={form[k]} onChange={(e) => set(k)(e.target.value)} maxLength={k === "country" ? 2 : undefined} />}
              </FormField>
            ))}
          </div>
        </fieldset>
        {custom.fields.defs.length > 0 && (
          <fieldset className="flex min-w-0 flex-col gap-1">
            <legend className="mb-2 text-sm font-medium">{t("customFields.title")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <CustomFieldInputs fields={custom.fields} form={customForm} base={customBase} errors={errors} onChange={setCustomForm} />
            </div>
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={cancel} disabled={pending}>
            {t("directory.company.cancel")}
          </Button>
          <Button type="submit" disabled={pending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </>
  );
}
