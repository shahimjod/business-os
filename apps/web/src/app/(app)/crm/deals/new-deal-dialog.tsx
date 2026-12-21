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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orbit/ui";
import { toMinor } from "@/components/crm/money";
import { useToast } from "@/components/toaster";
import { searchCompaniesAction } from "../../directory/people/actions";
import { createDealAction, searchPeopleAction } from "./actions";

export type DealPipeline = {
  id: string;
  name: string;
  isDefault: boolean;
  stages: { id: string; name: string; kind: "open" | "won" | "lost" }[];
};
type Pick = { id: string; name: string };

const firstOpen = (p: DealPipeline | undefined) => (p?.stages.find((s) => s.kind === "open") ?? p?.stages[0])?.id ?? null;

export function NewDealDialog(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  pipelines: DealPipeline[];
  currencies: { base: string | null; codes: string[] };
  onCreated(id: string): void;
}) {
  const toast = useToast();
  const initial = props.pipelines.find((p) => p.isDefault) ?? props.pipelines[0];
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(props.currencies.base);
  const [pipelineId, setPipelineId] = useState(initial?.id ?? null);
  const [stageId, setStageId] = useState(firstOpen(initial));
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [close, setClose] = useState("");
  const [companies, setCompanies] = useState<Pick[]>([]);
  const [people, setPeople] = useState<Pick[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    let live = true;
    // shortcut: first 100 companies and people, local filter; switch to Combobox server search
    void searchCompaniesAction("").then((r) => live && setCompanies(r));
    void searchPeopleAction("").then((r) => live && setPeople(r));
    return () => {
      live = false;
    };
  }, [props.open]);

  const pipeline = props.pipelines.find((p) => p.id === pipelineId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    // Without a known currency the amount cannot be read safely: the field is hidden and the service defaults to 0.
    const cur = currency ?? props.currencies.base;
    // Blank amount means 0; a typed one must parse.
    const minor = !cur || amount.trim() === "" ? ({ ok: true, amount: cur ? 0n : null } as const) : toMinor(amount, cur);
    if (!minor.ok) return setErrors({ amount: t("errors.invalid") });
    setBusy(true);
    let r;
    try {
      r = await createDealAction({
        name,
        amount: minor.amount,
        currency,
        pipelineId,
        stageId,
        companyId,
        personId,
        expectedCloseDate: close,
      });
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      if (r.toast) toast({ title: r.toast, tone: "danger" });
      return;
    }
    setErrors({});
    props.onOpenChange(false);
    props.onCreated(r.data.id);
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("crm.deals.new")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField label={t("crm.deal.field.name")} error={errors.name}>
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
          <FormField label={t("crm.deal.field.company")} error={errors.companyId}>
            {(p) => (
              <Combobox {...p} aria-label={t("crm.deal.field.company")} options={companies.map((c) => ({ value: c.id, label: c.name }))} value={companyId} onValueChange={setCompanyId} />
            )}
          </FormField>
          <FormField label={t("crm.deal.field.person")} error={errors.personId}>
            {(p) => (
              <Combobox {...p} aria-label={t("crm.deal.field.person")} options={people.map((c) => ({ value: c.id, label: c.name }))} value={personId} onValueChange={setPersonId} />
            )}
          </FormField>
          <FormField label={t("crm.deal.field.expectedCloseDate")} error={errors.expectedCloseDate}>
            {(p) => <Input {...p} type="date" className="tabular-nums" value={close} onChange={(e) => setClose(e.target.value)} />}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => props.onOpenChange(false)}>
              {t("crm.deal.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("crm.deal.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
