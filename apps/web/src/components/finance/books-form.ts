import { t } from "@orbit/core/i18n";
import type { Books, UpdateBooksInput } from "@orbit/module-finance/service";
import { changedFields } from "./changed-fields";

const emptyAddress = { street: "", building_no: "", district: "", city: "", postal_code: "", state: "" };
export type AddressForm = typeof emptyAddress;

/** What the form holds: texts as typed. */
export const emptyBooksForm = {
  country: "",
  legalName: "",
  legalNameAr: "",
  address: emptyAddress,
  addressAr: emptyAddress,
  /** India only: "unregistered" is the statement that the company has no GSTIN. */
  gst: "registered",
  taxNumber: "",
  idType: "CRN",
  idNumber: "",
  phone: "",
  email: "",
  /** India only: "yes" or "no", blank until answered. */
  einvoiceRequired: "",
  paymentTermsDays: "30",
  invoicePrefix: "INV",
  creditNotePrefix: "CN",
  quotePrefix: "QT",
  debitNotePrefix: "", // setup chooses a free one
  lockDate: "",
};
export type BooksForm = typeof emptyBooksForm;

/** Kinds of company id that a Saudi invoice knows (BR-KSA-08). */
export const SAUDI_ID_TYPES = ["CRN", "MOM", "MLS", "700", "SAG", "OTH"] as const;

/** Fields with their own place for an error. */
export const BOOKS_FIELDS = Object.entries(emptyBooksForm).flatMap(([key, v]) => (typeof v === "string" ? [key] : Object.keys(v).map((part) => `${key}.${part}`)));

type SavedBooks = Pick<Books, Exclude<keyof BooksForm, "address" | "addressAr" | "gst">> & { address: Partial<AddressForm>; addressAr: Partial<AddressForm> | null };

const addressForm = (a: Partial<AddressForm> | null): AddressForm => ({
  street: a?.street ?? "",
  building_no: a?.building_no ?? "",
  district: a?.district ?? "",
  city: a?.city ?? "",
  postal_code: a?.postal_code ?? "",
  state: a?.state ?? "",
});

const unregisteredInIndia = (b: SavedBooks) => b.country === "IN" && !b.taxNumber;

export const toBooksForm = (b: SavedBooks): BooksForm => ({
  country: b.country,
  legalName: b.legalName,
  legalNameAr: b.legalNameAr ?? "",
  address: addressForm(b.address),
  addressAr: addressForm(b.addressAr),
  gst: unregisteredInIndia(b) ? "unregistered" : "registered",
  taxNumber: b.taxNumber ?? "",
  idType: b.idType ?? "CRN",
  idNumber: b.idNumber ?? "",
  phone: b.phone ?? "",
  email: b.email ?? "",
  einvoiceRequired: unregisteredInIndia(b) ? "" : b.einvoiceRequired ? "yes" : "no", // not asked yet: the saved false is only the default
  paymentTermsDays: String(b.paymentTermsDays),
  invoicePrefix: b.invoicePrefix,
  creditNotePrefix: b.creditNotePrefix,
  quotePrefix: b.quotePrefix,
  debitNotePrefix: b.debitNotePrefix,
  lockDate: b.lockDate ?? "",
});

/** For the service, which checks everything. Setup ignores the lock date. */
export function booksInput(f: BooksForm) {
  const saudi = f.country === "SA";
  const indian = f.country === "IN";
  const unregistered = indian && f.gst === "unregistered";
  return {
    country: f.country,
    legalName: f.legalName,
    address: { ...f.address, state: indian ? f.address.state : "", country: f.country },
    taxNumber: unregistered ? "" : f.taxNumber,
    idNumber: f.idNumber,
    phone: f.phone,
    email: f.email,
    // India only. Companies that are not registered do not issue e-invoices, so they are not asked.
    notRegistered: indian ? unregistered : undefined,
    einvoiceRequired: !indian ? undefined : unregistered ? false : f.einvoiceRequired ? f.einvoiceRequired === "yes" : undefined,
    // Shown for Saudi Arabia only. Elsewhere undefined: what is saved stays.
    legalNameAr: saudi ? f.legalNameAr : undefined,
    addressAr: saudi ? { ...f.addressAr, country: f.country } : undefined,
    idType: saudi ? f.idType : undefined,
    // Number("") is 0, so a blank field would silently mean "due at once".
    paymentTermsDays: /^\d+$/.test(f.paymentTermsDays.trim()) ? Number(f.paymentTermsDays) : NaN,
    invoicePrefix: f.invoicePrefix,
    creditNotePrefix: f.creditNotePrefix,
    quotePrefix: f.quotePrefix,
    debitNotePrefix: f.debitNotePrefix,
    lockDate: f.lockDate || null,
  } satisfies UpdateBooksInput;
}

/** The changes since the form was opened with `base`. */
export function diffBooks(base: BooksForm, next: BooksForm): UpdateBooksInput {
  const input = booksInput(next);
  const changed = changedFields(booksInput(base), input);
  // The answer on e-invoices belongs to the registration, so it goes along even if it looks unchanged.
  if (next.gst !== base.gst) changed.einvoiceRequired = input.einvoiceRequired;
  if (next.country === base.country) return changed;
  // These mean something else in another country, so what the user saw goes along. Undefined: hidden, stays as saved.
  const { address, addressAr, legalNameAr, taxNumber, idType, idNumber } = input;
  return { ...changed, address, addressAr, legalNameAr, taxNumber, idType, idNumber };
}

/** Conflicts that come back at a field (`runBooksAction`). Their text already says what is wrong. */
const CONFLICTS = [t("errors.prefix_used"), t("errors.country_fixed"), t("errors.registration_fixed")];

/** The text for a field the server refused: the rule in plain words where the general message says too little. */
export function fieldText(key: string, form: BooksForm, message: string): string {
  if (CONFLICTS.includes(message)) return message;
  if (key === "country" && form.country === "SA") return t("finance.books.error.currency");
  if (key === "taxNumber" && form.country === "SA") return t("finance.books.error.taxNumber");
  if (key === "country" && form.country === "IN") return t("finance.books.error.india");
  if (key.endsWith("Prefix")) return t("finance.books.error.prefix");
  if (key === "paymentTermsDays") return t("finance.books.error.terms");
  const value = key.split(".").reduce<unknown>((v, part) => (v as Record<string, unknown> | undefined)?.[part], form);
  if (typeof value === "string" && !value.trim()) return t("errors.required");
  if (form.country === "IN" && key === "taxNumber") return t("finance.books.error.gstin");
  if (form.country === "IN" && key === "address.postal_code") return t("finance.address.pinInvalid");
  return message;
}

/** The year in which the current financial year started, on the calendar of the organization. */
export function currentFiscalYear(timeZone: string, startMonth: number, now = new Date()): number {
  const part = (type: "year" | "month") => Number(new Intl.DateTimeFormat("en", { [type]: "numeric", timeZone }).format(now));
  return part("month") >= startMonth ? part("year") : part("year") - 1;
}

/** "INV-2026-0042", or null while year or number are incomplete. */
export const numberPreview = (prefix: string, year: string, first: string): string | null =>
  /^\d{4}$/.test(year) && /^\d+$/.test(first.trim()) ? `${prefix}-${year}-${String(Number(first)).padStart(4, "0")}` : null;
