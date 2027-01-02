"use client";
import { useState, useTransition, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Archive, Pencil } from "lucide-react";
import { t } from "@orbit/core/i18n";
import { Button, DataTable, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Sheet, SheetContent, SheetDescription, SheetTitle, type DataTableProps } from "@orbit/ui";
import { archiveTaxRateAction, restoreTaxRateAction, saveTaxRateAction, type TaxRateInput } from "@/app/(app)/settings/tax-rates/actions";
import { changedFields } from "@/components/finance/changed-fields";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { bpsToPercent, percentToBps } from "@/lib/tax-percent";
import { CancelButton } from "./cancel-button";
import { CheckField } from "./check-field";
import { PageHeader } from "./page-states";
import type { TaxRateRow } from "./rows";
import { tableLabels } from "./table-labels";
import { useReturnFocus } from "@/components/use-return-focus";

const PAGE_SIZE = 25;
type Column = DataTableProps<TaxRateRow>["columns"][number];
const LIST = "/settings/tax-rates";

export function TaxRatesView({ rates, canManage, initialEditId }: { rates: TaxRateRow[]; canManage: boolean; initialEditId?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [editing, setEditing] = useState<TaxRateRow | "new" | null>(() => rates.find((r) => r.id === initialEditId) ?? null);
  const archiveTaxRate = useOrgAction(archiveTaxRateAction);
  const restoreTaxRate = useOrgAction(restoreTaxRateAction);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [page, setPage] = useState(1);
  const focus = useReturnFocus();
  const open = (r: TaxRateRow | "new") => {
    focus.remember();
    setEditing(r);
  };
  const visible = rates.filter((r) => !hidden.has(r.id));

  const setHiddenFor = (id: string, hide: boolean) =>
    setHidden((s) => {
      const n = new Set(s);
      if (hide) n.add(id);
      else n.delete(id);
      return n;
    });

  function close() {
    setEditing(null);
    if (pathname !== LIST) router.replace(LIST); // leave the deep link
  }

  async function archive(r: TaxRateRow) {
    setHiddenFor(r.id, true);
    const res = await archiveTaxRate(r.id);
    if (!res.ok) {
      setHiddenFor(r.id, false);
      toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });
      return;
    }
    toast({
      title: t("tax.archived", { name: r.name }),
      action: {
        label: t("common.undo"),
        onClick: async () => {
          const u = await restoreTaxRate(r.id);
          if (!u.ok) return toast({ title: u.toast ?? t("errors.conflict"), tone: "danger" });
          setHiddenFor(r.id, false);
          router.refresh();
        },
      },
    });
    router.refresh();
  }

  const columns: Column[] = [
    { id: "name", header: t("tax.name"), cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { id: "rate", header: t("tax.rate"), cell: ({ row }) => <span className="tabular">{t("tax.percent", { value: bpsToPercent(row.original.rateBps) })}</span> },
    {
      id: "type",
      header: t("tax.type"),
      cell: ({ row: { original: r } }) => (
        <>
          {r.inclusive ? t("tax.typeInclusive") : t("tax.typeExclusive")}
          {/* Under the type, not in a column of its own: that pushed the buttons off a 375 px screen. */}
          {r.rateBps === 0 && r.category && <span className="block text-xs text-text-muted">{t(`tax.category.${r.category}`)}</span>}
          {r.exemptionCode && <span className="block text-xs text-text-muted">{r.exemptionCode}</span>}
        </>
      ),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: () => <span className="sr-only">{t("members.actions")}</span>,
            cell: ({ row }) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" data-id={row.original.id} aria-label={t("tax.editLabel", { name: row.original.name })} onClick={() => open(row.original)}>
                  <Pencil aria-hidden className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label={t("tax.archiveLabel", { name: row.original.name })} onClick={() => void archive(row.original)}>
                  <Archive aria-hidden className="size-4" />
                </Button>
              </div>
            ),
          } satisfies Column,
        ]
      : []),
  ];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={t("tax.title")}
        subtitle={t("tax.subtitle")}
        action={canManage && <Button onClick={() => open("new")}>{t("tax.new")}</Button>}
      />
      <DataTable
        caption={t("tax.table")}
        columns={columns}
        rows={visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
        getRowId={(row) => row.id}
        total={visible.length}
        page={page}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
        sort={null}
        onSortChange={() => {}}
        empty={{ title: t("tax.empty"), description: t("tax.emptyBody") }}
        labels={tableLabels}
      />
      <Sheet open={editing !== null} onOpenChange={(o) => !o && close()}>
        <SheetContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus} className="overflow-y-auto">
          <SheetTitle>{editing === "new" ? t("tax.new") : t("tax.edit")}</SheetTitle>
          <SheetDescription>{t("tax.subtitle")}</SheetDescription>
          {editing !== null && (
            <TaxRateForm
              key={editing === "new" ? "new" : editing.id}
              rate={editing === "new" ? null : editing}
              readOnly={!canManage}
              onSaved={() => {
                toast({ title: t("tax.saved") });
                close();
                router.refresh();
              }}
              onError={(msg) => toast({ title: msg, tone: "danger" })}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** What the form starts with. "standard" is never chosen here: it belongs to every rate above 0 % and to no other. */
export const taxRateForm = (rate: TaxRateRow | null): Required<Omit<TaxRateInput, "id">> & Pick<TaxRateInput, "id"> => ({
  id: rate?.id,
  name: rate?.name ?? "",
  rate: rate ? bpsToPercent(rate.rateBps) : "",
  inclusive: rate?.inclusive ?? false,
  compound: rate?.compound ?? false,
  reverseCharge: rate?.reverseCharge ?? false,
  regionTag: rate?.regionTag ?? "",
  category: rate?.category && rate.category !== "standard" ? rate.category : "",
  exemptionCode: rate?.exemptionCode ?? "",
});

/** The changes since the form was opened with `base`. Category and code belong to the rate: they go along when it changes, and count at 0 % only. */
export function diffTaxRate(base: TaxRateInput, next: TaxRateInput): TaxRateInput {
  const { category, exemptionCode, ...changed } = changedFields(base, next);
  if (changed.rate !== undefined) Object.assign(changed, { category: next.category, exemptionCode: next.exemptionCode });
  else if (percentToBps(next.rate ?? "") === 0) Object.assign(changed, { category, exemptionCode });
  return { id: next.id, ...changed };
}

const NONE = "__none"; // a select item cannot have an empty value
const ZERO_CATEGORIES = ["zero", "exempt", "out_of_scope"] as const;

export function TaxRateForm({ rate, readOnly, onSaved, onError }: { rate: TaxRateRow | null; readOnly: boolean; onSaved: () => void; onError: (msg: string) => void }) {
  const saveTaxRate = useOrgAction(saveTaxRateAction);
  const [form, setForm] = useState(() => taxRateForm(rate));
  const [base] = useState(form);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (patch: Partial<TaxRateInput>) => setForm((f) => ({ ...f, ...patch }));

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await saveTaxRate(rate ? diffTaxRate(base, form) : form);
      if (res.ok) return onSaved();
      setErrors(res.fieldErrors ?? {});
      if (res.toast) onError(res.toast);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <FormField label={t("tax.name")} error={errors.name}>
        {(p) => <Input {...p} value={form.name} onChange={(e) => set({ name: e.target.value })} disabled={readOnly} required maxLength={100} />}
      </FormField>
      <FormField label={t("tax.rate")} hint={errors.rateBps ? undefined : t("tax.rateHint")} error={errors.rateBps}>
        {(p) => <Input {...p} value={form.rate} onChange={(e) => set({ rate: e.target.value })} disabled={readOnly} inputMode="decimal" required />}
      </FormField>
      {percentToBps(form.rate) === 0 && (
        <>
          <FormField label={t("tax.category")} hint={t("tax.categoryHint")} error={errors.category}>
            {(p) => (
              <Select value={form.category || NONE} onValueChange={(v) => set({ category: v === NONE ? "" : v })} disabled={readOnly}>
                <SelectTrigger {...p}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("tax.category.none")}</SelectItem>
                  {ZERO_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{t(`tax.category.${c}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField label={t("tax.exemptionCode")} hint={t("tax.exemptionCodeHint")} error={errors.exemptionCode}>
            {(p) => <Input {...p} value={form.exemptionCode} onChange={(e) => set({ exemptionCode: e.target.value })} disabled={readOnly} maxLength={50} autoComplete="off" />}
          </FormField>
        </>
      )}
      <CheckField label={t("tax.inclusive")} checked={form.inclusive} onChange={(inclusive) => set({ inclusive })} disabled={readOnly} error={errors.inclusive} />
      <CheckField label={t("tax.compound")} checked={form.compound} onChange={(compound) => set({ compound })} disabled={readOnly} error={errors.compound} />
      <CheckField label={t("tax.reverseCharge")} checked={form.reverseCharge} onChange={(reverseCharge) => set({ reverseCharge })} disabled={readOnly} />
      <FormField label={t("tax.regionTag")} error={errors.regionTag}>
        {(p) => <Input {...p} value={form.regionTag} onChange={(e) => set({ regionTag: e.target.value })} disabled={readOnly} maxLength={50} />}
      </FormField>
      {!readOnly && (
        <div className="flex justify-end gap-2">
          <CancelButton disabled={pending} />
          <Button type="submit" disabled={pending}>{t("common.save")}</Button>
        </div>
      )}
    </form>
  );
}
