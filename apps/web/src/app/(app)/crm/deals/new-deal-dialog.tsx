"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import {
  Button,
  type ComboboxOption,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orbit/ui";
import { CustomFieldInputs } from "@/components/custom-fields/custom-field-input";
import { createCustomFields, customFieldErrorKeys, customFieldRefused, unreadableInputs, type CustomFields, type CustomForm } from "@/components/custom-fields/values";
import { isPastDue, type CreateLinks } from "@/components/crm/link-options";
import { amountError, toMinor } from "@/components/crm/money";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { createDealAction } from "./actions";
import { DealLinks } from "./deal-links";
import { hasUnplacedError } from "../../directory/companies/[id]/company-form";

export type DealPipeline = {
  id: string;
  name: string;
  isDefault: boolean;
  stages: { id: string; name: string; kind: "open" | "won" | "lost" }[];
};

const firstOpen = (p: DealPipeline | undefined) => (p?.stages.find((s) => s.kind === "open") ?? p?.stages[0])?.id ?? null;

export function NewDealDialog(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  pipelines: DealPipeline[];
  currencies: { base: string | null; codes: string[] };
  customFields: CustomFields;
  /** The organization's date. */
  today: string;
  canCreateLinks: CreateLinks;
  onCreated(id: string): void;
  /** Preselected pipeline; the default one when absent. */
  pipelineId?: string;
  onCloseAutoFocus?(e: Event): void;
}) {
  const toast = useToast();
  const router = useRouter();
  const createDeal = useOrgAction(createDealAction);
  const initial = props.pipelines.find((p) => p.id === props.pipelineId) ?? props.pipelines.find((p) => p.isDefault) ?? props.pipelines[0];
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(props.currencies.base);
  const [pipelineId, setPipelineId] = useState(initial?.id ?? null);
  const [stageId, setStageId] = useState(firstOpen(initial));
  const [company, setCompany] = useState<ComboboxOption | null>(null);
  const [person, setPerson] = useState<ComboboxOption | null>(null);
  const [close, setClose] = useState("");
  const [custom, setCustom] = useState<CustomForm>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);

  const pipeline = props.pipelines.find((p) => p.id === pipelineId);
  const open = pipeline?.stages.find((s) => s.id === stageId)?.kind === "open";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const unreadable = unreadableInputs(e.currentTarget);
    if (unreadable) return setErrors(unreadable);
    // Without a known currency the amount cannot be read safely: the field is hidden and the service defaults to 0.
    const cur = currency ?? props.currencies.base;
    // Blank amount means 0; a typed one must parse.
    const minor = !cur || amount.trim() === "" ? ({ ok: true, amount: cur ? 0n : null } as const) : toMinor(amount, cur);
    if (!minor.ok) return setErrors({ amount: amountError(amount) });
    setBusy(true);
    let r;
    try {
      r = await createDeal({
        name,
        amount: minor.amount,
        currency,
        pipelineId,
        stageId,
        companyId: company?.value ?? null,
        personId: person?.value ?? null,
        expectedCloseDate: close,
        customFields: createCustomFields(props.customFields, custom),
      });
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      if (customFieldRefused(r.fieldErrors)) router.refresh();
      const placed = ["name", "amount", "currency", "pipelineId", "stageId", "companyId", "personId", "expectedCloseDate", ...customFieldErrorKeys(props.customFields)];
      if (r.toast || hasUnplacedError(r.fieldErrors, placed)) toast({ title: r.toast ?? t("errors.invalid"), tone: "danger" });
      return;
    }
    setErrors({});
    props.onOpenChange(false);
    props.onCreated(r.data.id);
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={props.onCloseAutoFocus} className={props.customFields.defs.length ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : undefined}>
        <DialogHeader>
          <DialogTitle>{t("crm.deals.new")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField required label={t("crm.deal.field.name")} error={errors.name}>
            {(p) => <Input {...p} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            {(currency ?? props.currencies.base) && (
              <FormField label={t("crm.deal.field.amount")} error={errors.amount}>
                {(p) => <Input {...p} inputMode="decimal" className="tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} />}
              </FormField>
            )}
            {props.currencies.codes.length > 0 && (
              <FormField label={t("crm.deal.field.currency")} error={errors.currency}>
                {(p) => (
                  <Select value={currency ?? undefined} onValueChange={setCurrency}>
                    <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {props.currencies.codes.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {props.pipelines.length > 1 && (
              <FormField label={t("crm.deal.field.pipeline")} error={errors.pipelineId}>
                {(p) => (
                  <Select
                    value={pipelineId ?? undefined}
                    onValueChange={(v) => {
                      setPipelineId(v);
                      setStageId(firstOpen(props.pipelines.find((x) => x.id === v)));
                    }}
                  >
                    <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {props.pipelines.map((x) => (
                        <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            )}
            <FormField label={t("crm.deal.field.stage")} error={errors.stageId}>
              {(p) => (
                <Select value={stageId ?? undefined} onValueChange={setStageId}>
                  <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(pipeline?.stages ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>
          <DealLinks company={company} person={person} onCompany={setCompany} onPerson={setPerson} canCreate={props.canCreateLinks} errors={errors} onBusy={setLinking} />
          <FormField label={t("crm.deal.field.expectedCloseDate")} hint={isPastDue(close, open, props.today) ? t("crm.deal.pastDueHint") : undefined} error={errors.expectedCloseDate}>
            {(p) => <Input {...p} name="expectedCloseDate" type="date" className="tabular-nums" value={close} onChange={(e) => setClose(e.target.value)} />}
          </FormField>
          <CustomFieldInputs fields={props.customFields} form={custom} errors={errors} onChange={setCustom} />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => props.onOpenChange(false)}>
              {t("crm.deal.cancel")}
            </Button>
            <Button type="submit" disabled={busy || linking}>
              {t("crm.deal.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
