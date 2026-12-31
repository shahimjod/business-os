"use client";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { COUNTRIES } from "@orbit/core/contact";
import { t } from "@orbit/core/i18n";
import { Button, Combobox, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@orbit/ui";
import { unreadableInputs } from "@/components/custom-fields/values";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import { BOOKS_FIELDS, booksInput, diffBooks, fieldText, SAUDI_ID_TYPES, type AddressForm, type BooksForm } from "./books-form";

const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));
const legend = "mb-2 text-sm font-semibold";

/** The settings of the books, for setup and for editing. The other fields follow the country, so it comes first. */
export function BooksFields(props: {
  initial: BooksForm;
  /** Null during setup. */
  savedCountry: string | null;
  canManageTax: boolean;
  submitLabel: string;
  /** Shown under the country, before the other fields. */
  children?: React.ReactNode;
  /** Gets everything during setup, else only what was changed. */
  save(input: ReturnType<typeof diffBooks>): Promise<ActionResult>;
  onSaved(): void;
}) {
  const toast = useToast();
  const [base] = useState(props.initial); // what the user saw, also when the page refreshes behind the open form
  const [form, setForm] = useState(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  const set = (patch: Partial<BooksForm>) => setForm((f) => ({ ...f, ...patch }));
  const saudi = form.country === "SA";
  // shortcut: Indian books need other accounts, remove this with FIN-5b.
  const indian = form.country === "IN" && props.savedCountry !== "IN";
  // The service creates the Saudi tax rates when the books become Saudi.
  const missingTax = saudi && props.savedCountry !== "SA" && !props.canManageTax;

  // The form is longer than a screen: go to the first field that was refused.
  useEffect(() => {
    if (Object.keys(errors).length) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const unreadable = unreadableInputs(ref.current!);
    if (unreadable) return setErrors(unreadable);
    start(async () => {
      const res = await props.save(props.savedCountry === null ? booksInput(form) : diffBooks(base, form));
      if (res.ok) return props.onSaved();
      const refused = Object.entries(res.fieldErrors ?? {});
      setErrors(Object.fromEntries(refused.map(([key, message]) => [key, fieldText(key, form, message)])));
      if (res.toast || refused.some(([key]) => !BOOKS_FIELDS.includes(key))) toast({ title: res.toast ?? t("errors.invalid"), tone: "danger" });
    });
  }

  const input = (key: "legalName" | "legalNameAr" | "taxNumber" | "idNumber" | "paymentTermsDays" | "lockDate", label: string, hint?: string, attrs?: React.ComponentProps<typeof Input>) => (
    <FormField label={label} hint={hint} error={errors[key]}>
      {(p) => <Input {...p} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...attrs} />}
    </FormField>
  );
  const prefix = (key: "invoicePrefix" | "creditNotePrefix" | "quotePrefix" | "debitNotePrefix", label: string, optionalHint?: string) => (
    <FormField label={label} hint={optionalHint} error={errors[key]}>
      {(p) => <Input {...p} value={form[key]} onChange={(e) => set({ [key]: e.target.value.toUpperCase() })} required={!optionalHint} maxLength={4} autoComplete="off" />}
    </FormField>
  );
  const address = (key: "address" | "addressAr", title: string, hint?: string, attrs?: React.ComponentProps<typeof Input>) => {
    const part = (name: keyof AddressForm, label: string, required: boolean, maxLength: number) => (
      <FormField label={label} error={errors[`${key}.${name}`]}>
        {(p) => <Input {...p} value={form[key][name]} onChange={(e) => set({ [key]: { ...form[key], [name]: e.target.value } })} required={required} maxLength={maxLength} {...attrs} />}
      </FormField>
    );
    return (
      <fieldset>
        <legend className={legend}>{title}</legend>
        {hint && <p className="mb-2 text-sm text-text-muted">{hint}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {part("street", t("finance.address.street"), true, 200)}
          {part("building_no", saudi ? t("finance.address.building") : t("finance.address.buildingOptional"), saudi, 20)}
          {part("district", saudi ? t("finance.address.district") : t("finance.address.districtOptional"), saudi, 100)}
          {part("city", t("finance.address.city"), true, 100)}
          {part("postal_code", saudi ? t("finance.address.postalCode") : t("finance.address.postalCodeOptional"), saudi, 20)}
        </div>
      </fieldset>
    );
  };

  return (
    <form ref={ref} onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FormField label={t("finance.books.country")} hint={saudi ? t("finance.books.countrySaudi") : t("finance.books.countryHint")} error={indian ? t("finance.books.error.india") : errors.country}>
        {(p) => (
          <Combobox
            {...p}
            aria-label={t("finance.books.country")}
            options={COUNTRY_OPTIONS}
            value={form.country || null}
            onValueChange={(v) => v && set({ country: v })}
            searchPlaceholder={t("org.search")}
            emptyText={t("org.noResults")}
          />
        )}
      </FormField>
      {missingTax && <p role="alert" className="text-sm text-danger">{t("errors.org.tax.manage")}</p>}
      {form.country && !indian && (
        <>
          {props.children}
          {input("legalName", t("finance.books.legalName"), t("finance.books.legalNameHint"), { required: true, maxLength: 200, autoComplete: "organization" })}
          {saudi && input("legalNameAr", t("finance.books.legalNameAr"), t("finance.books.legalNameArHint"), { required: true, maxLength: 200, dir: "rtl", lang: "ar" })}
          {input("taxNumber", saudi ? t("finance.books.vatNumber") : t("finance.books.taxNumberOptional"), saudi ? t("finance.books.vatNumberHint") : undefined, {
            required: saudi,
            maxLength: 50,
            inputMode: saudi ? "numeric" : undefined,
          })}
          {saudi ? (
            <>
              <FormField label={t("finance.books.idType")} error={errors.idType}>
                {(p) => (
                  <Select value={form.idType} onValueChange={(idType) => set({ idType })}>
                    <SelectTrigger {...p}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SAUDI_ID_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>{t(`finance.books.idType.${type}`)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              {input("idNumber", t("finance.books.idNumber"), t("finance.books.idNumberHint"), { required: true, maxLength: 50 })}
            </>
          ) : (
            input("idNumber", t("finance.books.idNumberOptional"), undefined, { maxLength: 50 })
          )}
          {address("address", saudi ? t("finance.address.titleEn") : t("finance.address.title"), saudi ? t("finance.address.saudiHint") : undefined)}
          {saudi && address("addressAr", t("finance.address.titleAr"), t("finance.address.arHint"), { dir: "rtl", lang: "ar" })}
          <fieldset>
            <legend className={legend}>{t("finance.books.documents")}</legend>
            <p className="mb-2 text-sm text-text-muted">{t("finance.books.prefixHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {prefix("invoicePrefix", t("finance.books.invoicePrefix"))}
              {prefix("creditNotePrefix", t("finance.books.creditNotePrefix"))}
              {prefix("quotePrefix", t("finance.books.quotePrefix"))}
              {prefix("debitNotePrefix", t("finance.books.debitNotePrefix"), props.savedCountry === null ? t("finance.books.debitNotePrefixHint") : undefined)}
            </div>
          </fieldset>
          {input("paymentTermsDays", t("finance.books.terms"), t("finance.books.termsHint"), { required: true, inputMode: "numeric", maxLength: 3 })}
          {props.savedCountry !== null && input("lockDate", t("finance.books.lockDate"), t("finance.books.lockDateHint"), { type: "date", name: "lockDate" })}
          <div className="flex justify-end">
            <Button type="submit" disabled={pending || missingTax}>{props.submitLabel}</Button>
          </div>
        </>
      )}
    </form>
  );
}
