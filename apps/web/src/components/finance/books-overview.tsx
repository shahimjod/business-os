"use client";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { COUNTRIES } from "@orbit/core/contact";
import { t } from "@orbit/core/i18n";
import { GST_STATES } from "@orbit/module-finance/gstin";
import type { Books, SetFirstNumberInput } from "@orbit/module-finance/service";
import { Button, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Sheet, SheetContent, SheetDescription, SheetTitle } from "@orbit/ui";
import { PageHeader } from "@/components/settings/page-states";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { useReturnFocus } from "@/components/use-return-focus";
import { setFirstNumberAction, updateBooksAction } from "./actions";
import { BooksFields } from "./books-fields";
import { numberPreview, toBooksForm } from "./books-form";
import { formatDate, monthName } from "./dates";

const countryName = (code: string) => COUNTRIES.find((c) => c.code === code)?.name ?? code;
const stateName = (code: string) => GST_STATES.find((s) => s.code === code)?.name ?? code;
const addressText = (a: Books["address"]) => [a.street, a.building_no, a.district, a.city, a.state && stateName(a.state), a.postal_code, countryName(a.country)].filter(Boolean).join(", ");

/** `fiscalYear` is the current one, or null for people who may only read. */
export function BooksOverview({ books, fiscalYear, canManageTax }: { books: Books; fiscalYear: number | null; canManageTax: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const updateBooks = useOrgAction(updateBooksAction);
  const [editing, setEditing] = useState(false);
  const focus = useReturnFocus();

  const indian = books.country === "IN";
  const facts: [string, ReactNode][] = [
    [t("finance.books.legalName"), books.legalName],
    ...(books.legalNameAr ? ([[t("finance.books.legalNameAr"), <span key="ar" dir="rtl" lang="ar">{books.legalNameAr}</span>]] as [string, ReactNode][]) : []),
    [t("finance.books.country"), countryName(books.country)],
    [t("finance.address.title"), addressText(books.address)],
    ...(indian
      ? ([
          [t("finance.address.state"), `${stateName(books.address.state!)} (${books.address.state})`],
          [t("finance.books.gstin"), books.taxNumber ?? t("finance.books.gst.unregistered")],
          [t("finance.books.einvoice.fact"), books.einvoiceRequired ? t("finance.books.einvoice.yes") : t("finance.books.einvoice.no")],
        ] as [string, ReactNode][])
      : ([[t("finance.books.taxNumber"), books.taxNumber ?? "—"]] as [string, ReactNode][])),
    [t("finance.books.idNumber"), books.idNumber ? [books.idType, books.idNumber].filter(Boolean).join(" ") : "—"],
    [t("finance.books.phone"), books.phone ?? "—"],
    [t("finance.books.email"), books.email ?? "—"],
    [t("finance.books.currency"), books.baseCurrency],
    [t("finance.books.fiscalYear"), monthName(books.fiscalYearStartMonth)],
    [t("finance.books.prefixes"), [books.invoicePrefix, books.creditNotePrefix, books.quotePrefix, books.debitNotePrefix].join(", ")],
    [t("finance.books.terms"), t("finance.books.termsValue", { count: books.paymentTermsDays })],
    [t("finance.books.lockDate"), books.lockDate ? formatDate(books.lockDate) : t("finance.books.notLocked")],
  ];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <PageHeader
        title={t("nav.financeBooks")}
        subtitle={t("finance.books.subtitle")}
        action={
          fiscalYear !== null && (
            <Button
              onClick={() => {
                focus.remember();
                setEditing(true);
              }}
            >
              {t("finance.books.edit")}
            </Button>
          )
        }
      />
      <dl className="grid gap-4 rounded-(--radius-md) border border-border bg-surface-1 p-4 text-sm wrap-anywhere sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {fiscalYear !== null && <FirstNumber books={books} fiscalYear={fiscalYear} />}
      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus} className="overflow-y-auto">
          <SheetTitle>{t("finance.books.edit")}</SheetTitle>
          <SheetDescription>{t("finance.books.editBody")}</SheetDescription>
          <BooksFields
            initial={toBooksForm(books)}
            savedCountry={books.country}
            canManageTax={canManageTax}
            submitLabel={t("common.save")}
            save={updateBooks}
            onSaved={() => {
              toast({ title: t("finance.books.saved") });
              setEditing(false);
              router.refresh();
            }}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}

const KINDS = ["invoice", "credit_note", "debit_note", "quote"] as const;

function FirstNumber({ books, fiscalYear }: { books: Books; fiscalYear: number }) {
  const toast = useToast();
  const setFirstNumber = useOrgAction(setFirstNumberAction);
  const [kind, setKind] = useState<SetFirstNumberInput["kind"]>("invoice");
  const [year, setYear] = useState(String(fiscalYear));
  const [first, setFirst] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const preview = numberPreview({ invoice: books.invoicePrefix, credit_note: books.creditNotePrefix, debit_note: books.debitNotePrefix, quote: books.quotePrefix }[kind], year, first);

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const number = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN); // Number("") is 0
      const res = await setFirstNumber({ kind, fiscalYear: number(year), firstNumber: number(first) });
      setErrors(res.ok ? {} : (res.fieldErrors ?? {}));
      if (res.ok) {
        toast({ title: t("finance.first.saved", { number: preview ?? first }) });
        setFirst("");
      } else if (res.toast) toast({ title: res.toast, tone: "danger" });
    });
  }

  return (
    <section aria-labelledby="first-number" className="flex flex-col gap-3 rounded-(--radius-md) border border-border bg-surface-1 p-4">
      <div className="flex flex-col gap-1">
        <h2 id="first-number" className="text-base font-semibold">{t("finance.first.title")}</h2>
        <p className="text-sm text-text-muted">{t("finance.first.body")}</p>
      </div>
      <form onSubmit={submit} noValidate className="grid items-start gap-3 sm:grid-cols-3">
        <FormField label={t("finance.first.kind")} error={errors.kind}>
          {(p) => (
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger {...p}><SelectValue /></SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k} value={k}>{t(`finance.kind.${k}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField label={t("finance.first.year")} hint={t("finance.first.yearHint")} error={errors.fiscalYear && t("finance.first.yearInvalid")}>
          {(p) => <Input {...p} value={year} onChange={(e) => setYear(e.target.value)} inputMode="numeric" maxLength={4} required className="tabular-nums" />}
        </FormField>
        <FormField label={t("finance.first.number")} hint={preview ? t("finance.first.preview", { number: preview }) : undefined} error={errors.firstNumber && t("finance.first.numberInvalid")}>
          {(p) => <Input {...p} value={first} onChange={(e) => setFirst(e.target.value)} inputMode="numeric" maxLength={6} required className="tabular-nums" />}
        </FormField>
        <div className="flex justify-end sm:col-span-3">
          <Button type="submit" variant="secondary" disabled={pending}>{t("finance.first.save")}</Button>
        </div>
      </form>
    </section>
  );
}
