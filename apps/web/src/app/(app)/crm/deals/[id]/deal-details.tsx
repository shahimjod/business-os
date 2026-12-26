"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, Combobox, type ComboboxOption, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { CustomFieldValues } from "@/components/custom-fields/custom-field-value";
import type { RecordCustomFields } from "@/components/custom-fields/load";
import { adoptNewFields, customFieldErrorKeys, customFieldRefused, diffCustomFields, unreadableInputs } from "@/components/custom-fields/values";
import { amountError, formatAmount, fromMinor, toMinor } from "@/components/crm/money";
import { formatDay } from "@/components/module/record-activity";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { searchCompaniesAction } from "../../../directory/people/actions";
import { hasUnplacedError } from "../../../directory/companies/[id]/company-form";
import { searchPeopleAction } from "../actions";
import { moveStageAction, saveDealAction } from "./actions";
import { diffDeal, type DealValues } from "./deal-form";

type Link = { id: string | null; name: string | null };
export type DealForm = {
  id: string;
  name: string;
  amount: bigint;
  currency: string;
  expectedCloseDate: string | null;
  stageId: string;
  company: Link;
  person: Link;
};
const valuesOf = (d: DealForm): DealValues => ({
  name: d.name,
  amount: d.amount,
  currency: d.currency,
  expectedCloseDate: d.expectedCloseDate ?? "",
  companyId: d.company.id,
  personId: d.person.id,
});

const toOption = (l: Link): ComboboxOption | null => (l.id ? { value: l.id, label: l.name ?? l.id } : null);

export function DealDetails(props: {
  deal: DealForm;
  stages: { id: string; name: string }[];
  ownerName: string | null;
  currencies: string[];
  custom: RecordCustomFields;
  canEdit: boolean;
}) {
  const { deal, custom } = props;
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  // What the form was opened with: a later server refresh must not make untouched fields look edited.
  const [base, setBase] = useState(() => valuesOf(deal));
  const [name, setName] = useState(deal.name);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(deal.currency);
  const [close, setClose] = useState(deal.expectedCloseDate ?? "");
  const [company, setCompany] = useState(toOption(deal.company));
  const [person, setPerson] = useState(toOption(deal.person));
  const saveDeal = useOrgAction(saveDealAction);
  const moveStage = useOrgAction(moveStageAction);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Custom fields follow the same rule as `base`, per field.
  const [customBase, setCustomBase] = useState(custom.form);
  const [customForm, setCustomForm] = useState(custom.form);
  // A field restored while the form is open. Set during render, so it is never shown blank.
  const adoptedBase = adoptNewFields(custom.form, customBase);
  if (adoptedBase !== customBase) setCustomBase(adoptedBase);
  const adoptedForm = adoptNewFields(custom.form, customForm);
  if (adoptedForm !== customForm) setCustomForm(adoptedForm);

  function begin() {
    setBase(valuesOf(deal));
    setName(deal.name);
    setAmount(fromMinor(deal.amount, deal.currency));
    setCurrency(deal.currency);
    setClose(deal.expectedCloseDate ?? "");
    setCompany(toOption(deal.company));
    setPerson(toOption(deal.person));
    setCustomBase(custom.form);
    setCustomForm(custom.form);
    setErrors({});
    setEditing(true);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    const minor = toMinor(amount, currency);
    if (!minor.ok) return setErrors({ amount: amountError(amount) });
    const next = { name, amount: minor.amount, currency, expectedCloseDate: close, companyId: company?.value ?? null, personId: person?.value ?? null };
    const f = diffDeal(base, next);
    const customChanges = diffCustomFields(custom.fields, customBase, customForm);
    if (Object.keys(customChanges).length) f.customFields = customChanges;
    start(async () => {
      const r = Object.keys(f).length ? await saveDeal(deal.id, f) : ({ ok: true, data: undefined } as const);
      if (r.ok) {
        setEditing(false);
        router.refresh();
        return;
      }
      // A refused custom field can mean its definition changed: get the current ones. What the user typed stays.
      if (customFieldRefused(r.fieldErrors)) router.refresh();
      setErrors(r.fieldErrors ?? {});
      const placed = ["name", "amount", "currency", "companyId", "personId", "expectedCloseDate", ...customFieldErrorKeys(custom.fields)];
      if (r.toast || hasUnplacedError(r.fieldErrors, placed)) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
    });
  }

  function move(toStageId: string) {
    start(async () => {
      const r = await moveStage(deal.id, toStageId, deal.stageId);
      if (!r.ok) toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
      if (r.ok || !r.orgSwitched) router.refresh();
    });
  }

  const stageName = props.stages.find((s) => s.id === deal.stageId)?.name ?? null;
  const stageSelect = (
    <Select value={deal.stageId} onValueChange={move} disabled={pending || !props.canEdit}>
      <SelectTrigger aria-label={t("crm.deal.field.stage")}><SelectValue /></SelectTrigger>
      <SelectContent>
        {props.stages.map((s) => (
          <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const header = (
    <div className="flex h-11 items-center justify-between px-4">
      <h2 className="text-sm font-medium">{t("crm.deal.overview")}</h2>
      {props.canEdit && !editing && (
        <Button variant="secondary" size="sm" onClick={begin}>
          <Pencil aria-hidden className="size-4" />
          {t("crm.deal.edit")}
        </Button>
      )}
    </div>
  );

  if (!editing) {
    const rows: [string, React.ReactNode][] = [
      [t("crm.deal.field.name"), deal.name],
      [t("crm.deal.field.amount"), <span key="a" className="tabular-nums">{formatAmount(deal.amount, deal.currency)}</span>],
      [t("crm.deal.field.stage"), props.canEdit ? stageSelect : stageName],
      [t("crm.deal.field.expectedCloseDate"), deal.expectedCloseDate ? <span key="c" className="tabular-nums">{formatDay(deal.expectedCloseDate)}</span> : null],
      [t("crm.deal.field.owner"), props.ownerName],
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
          <FormField label={t("crm.deal.field.name")} error={errors.name}>
            {(p) => <Input {...p} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
          </FormField>
          <FormField label={t("crm.deal.field.amount")} error={errors.amount}>
            {(p) => <Input {...p} inputMode="decimal" className="tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </FormField>
          {(props.currencies.length > 1 || errors.currency) && (
            <FormField label={t("crm.deal.field.currency")} error={errors.currency}>
              {(p) => (
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {props.currencies.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          )}
          <FormField label={t("crm.deal.field.expectedCloseDate")} error={errors.expectedCloseDate}>
            {(p) => <Input {...p} name="expectedCloseDate" type="date" className="tabular-nums" value={close} onChange={(e) => setClose(e.target.value)} />}
          </FormField>
          <FormField label={t("crm.deal.field.company")} error={errors.companyId}>
            {(p) => <Combobox {...p} aria-label={t("crm.deal.field.company")} options={company ? [company] : []} value={company?.value ?? null} onValueChange={(_, o) => setCompany(o)} onSearch={searchCompaniesAction} loadingText={t("common.loading")} errorText={t("auth.genericError")} />}
          </FormField>
          <FormField label={t("crm.deal.field.person")} error={errors.personId}>
            {(p) => <Combobox {...p} aria-label={t("crm.deal.field.person")} options={person ? [person] : []} value={person?.value ?? null} onValueChange={(_, o) => setPerson(o)} onSearch={searchPeopleAction} loadingText={t("common.loading")} errorText={t("auth.genericError")} />}
          </FormField>
        </div>
        {custom.fields.defs.length > 0 && (
          <fieldset className="flex min-w-0 flex-col gap-1">
            <legend className="mb-2 text-sm font-medium">{t("customFields.title")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <CustomFieldInputs fields={custom.fields} form={customForm} base={customBase} errors={errors} onChange={setCustomForm} />
            </div>
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setEditing(false)} disabled={pending}>
            {t("crm.deal.cancel")}
          </Button>
          <Button type="submit" disabled={pending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </>
  );
}
