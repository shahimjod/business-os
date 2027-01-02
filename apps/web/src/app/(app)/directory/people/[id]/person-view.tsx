"use client";
import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, Combobox, type ComboboxOption, FormField, Input, focusRing } from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { CustomFieldValues } from "@/components/custom-fields/custom-field-value";
import type { RecordCustomFields } from "@/components/custom-fields/load";
import { adoptNewFields, customFieldErrorKeys, diffCustomFields, unreadableInputs } from "@/components/custom-fields/values";
import type { MemberOption } from "@/components/directory/members";
import { OwnerSelect } from "@/components/directory/owner-select";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { archivePersonAction, restorePersonAction, savePersonAction } from "./actions";
import { hasUnplacedError } from "../../companies/[id]/company-form";
import { searchCompaniesAction } from "../actions";
import { diffPerson, type PersonFields } from "./person-form";

export type PersonData = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  companyId: string | null;
  companyName: string | null;
  ownerId: string;
};

const dash = "-";

/** Archive / Restore button for the record header. */
export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const setArchived = useOrgAction(archived ? restorePersonAction : archivePersonAction);
  const run = () =>
    start(async () => {
      const res = await setArchived(id);
      if (!res.ok) return toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });
      toast({ title: archived ? t("directory.person.restored") : t("directory.person.archivedToast") });
      router.refresh();
    });
  return (
    <Button variant="secondary" onClick={run} disabled={pending}>
      {archived ? t("directory.restore") : t("directory.archive")}
    </Button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/** Overview details card; the Edit form swaps in when the user may update an active person. */
export function PersonDetails({ person, custom, ownerName, owners, canEdit }: { person: PersonData; custom: RecordCustomFields; ownerName: string | null; owners: MemberOption[]; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <div>
      <div className="flex h-11 items-center justify-between px-4">
        <h2 className="text-sm font-medium">{t("directory.person.details")}</h2>
        {canEdit && !editing && (
          <Button variant="ghost" onClick={() => setEditing(true)}>
            {t("directory.person.edit")}
          </Button>
        )}
      </div>
      <div className="border-t border-border p-4">
        {editing ? (
          <PersonForm person={person} custom={custom} owners={owners} onDone={() => setEditing(false)} />
        ) : (
          <>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Row label={t("directory.field.firstName")}>{person.firstName}</Row>
              <Row label={t("directory.field.lastName")}>{person.lastName || dash}</Row>
              <Row label={t("directory.field.email")}>{person.email || dash}</Row>
              <Row label={t("directory.field.phone")}>{person.phone || dash}</Row>
              <Row label={t("directory.field.jobTitle")}>{person.jobTitle || dash}</Row>
              <Row label={t("directory.field.company")}>
                {person.companyId ? (
                  <Link href={`/directory/companies/${person.companyId}`} className={`text-accent-text underline ${focusRing}`}>
                    {person.companyName ?? t("directory.person.openCompany")}
                  </Link>
                ) : (
                  dash
                )}
              </Row>
              <Row label={t("directory.field.owner")}>{ownerName ?? dash}</Row>
            </dl>
            <CustomFieldValues custom={custom} className="mt-4 [&>dl]:gap-4" />
          </>
        )}
      </div>
    </div>
  );
}

function PersonForm({ person, custom, owners, onDone }: { person: PersonData; custom: RecordCustomFields; owners: MemberOption[]; onDone: () => void }) {
  const router = useRouter();
  const toast = useToast();
  // What the form was opened with (or last saved): a later server refresh must not make untouched fields look edited.
  const [base, setBase] = useState<PersonFields>(() => ({
    firstName: person.firstName,
    lastName: person.lastName ?? "",
    email: person.email ?? "",
    phone: person.phone ?? "",
    jobTitle: person.jobTitle ?? "",
    companyId: person.companyId,
  }));
  const [v, setV] = useState(base);
  // Custom fields follow the same rule, per field.
  const [customBase, setCustomBase] = useState(custom.form);
  const [customForm, setCustomForm] = useState(custom.form);
  // A field restored while the form is open. Set during render, so it is never shown blank.
  const adoptedBase = adoptNewFields(custom.form, customBase);
  if (adoptedBase !== customBase) setCustomBase(adoptedBase);
  const adoptedForm = adoptNewFields(custom.form, customForm);
  if (adoptedForm !== customForm) setCustomForm(adoptedForm);
  const [company, setCompany] = useState<ComboboxOption | null>(
    person.companyId ? { value: person.companyId, label: person.companyName ?? person.companyId } : null,
  );
  // null = untouched: follows the server value, so a refresh after a teammate's owner change is not reverted on Save.
  const [ownerChoice, setOwnerChoice] = useState<string | null>(null);
  const ownerId = ownerChoice ?? person.ownerId;
  const savePerson = useOrgAction(savePersonAction);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const set = (k: Exclude<keyof PersonFields, "companyId">) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    const next = { ...v, companyId: company?.value ?? null };
    const customFields = diffCustomFields(custom.fields, customBase, customForm);
    const changes = { ...diffPerson(base, next), ...(Object.keys(customFields).length ? { customFields } : {}) };
    const owner = ownerChoice && ownerChoice !== person.ownerId ? ownerId : undefined;
    if (!Object.keys(changes).length && !owner) return onDone();
    start(async () => {
      const res = await savePerson(person.id, changes, owner);
      if (res.saved) {
        setBase(next);
        setCustomBase(customForm);
      }
      if (res.ok) {
        toast({ title: t("directory.person.saved") });
        onDone();
        router.refresh();
        return;
      }
      setErrors(res.fieldErrors ?? {});
      if (!res.orgSwitched) router.refresh(); // any failed save may follow a partly saved update (e.g. owner step): show the saved state
      const placed = [...Object.keys(next), ...(owners.length > 0 ? ["ownerId"] : []), ...customFieldErrorKeys(custom.fields)];
      if (res.toast || hasUnplacedError(res.fieldErrors, placed)) toast({ title: res.toast ?? t("errors.invalid"), tone: "danger" });
    });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField label={t("directory.field.requiredMark", { field: t("directory.field.firstName") })} error={errors.firstName}>
        {(p) => <Input {...p} value={v.firstName} onChange={set("firstName")} required maxLength={200} />}
      </FormField>
      <FormField label={t("directory.field.lastName")} error={errors.lastName}>
        {(p) => <Input {...p} value={v.lastName} onChange={set("lastName")} maxLength={200} />}
      </FormField>
      <FormField label={t("directory.field.email")} error={errors.email}>
        {(p) => <Input {...p} type="email" value={v.email} onChange={set("email")} maxLength={254} />}
      </FormField>
      <FormField label={t("directory.field.phone")} error={errors.phone}>
        {(p) => <Input {...p} type="tel" value={v.phone} onChange={set("phone")} maxLength={50} />}
      </FormField>
      <FormField label={t("directory.field.jobTitle")} error={errors.jobTitle}>
        {(p) => <Input {...p} value={v.jobTitle} onChange={set("jobTitle")} maxLength={200} />}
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
            placeholder={t("directory.person.companyPlaceholder")}
            searchPlaceholder={t("directory.person.companySearch")}
            emptyText={t("directory.person.companyEmpty")}
          />
        )}
      </FormField>
      {owners.length > 0 && (
        <OwnerSelect options={owners} value={ownerId} onChange={setOwnerChoice} label={t("directory.field.owner")} error={errors.ownerId} />
      )}
      {custom.fields.defs.length > 0 && (
        <fieldset className="min-w-0 sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">{t("customFields.title")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <CustomFieldInputs fields={custom.fields} form={customForm} base={customBase} errors={errors} onChange={setCustomForm} />
          </div>
        </fieldset>
      )}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" disabled={pending} onClick={onDone}>
          {t("directory.person.cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
