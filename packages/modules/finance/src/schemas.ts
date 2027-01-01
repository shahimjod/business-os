import { isCountryCode, noNul, opt } from "@orbit/core/contact";
import { z } from "zod";
import { countryRules } from "./countries";

const text = (max: number) => z.string().trim().min(1).max(max).refine(noNul);
/** Blank counts as missing. */
const blankable = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());
const optionalText = (max: number) => blankable(text(max));
const country = z.string().refine(isCountryCode, "ISO 3166-1 alpha-2 code");

/** A calendar date, YYYY-MM-DD. The limit keeps the financial year within what the database stores. */
export const calendarDate = z.iso.date().refine((d) => d >= "1900-01-01", "too early");

/** Street, city and country are always required, the other parts by the rules of the country. */
export const financeAddress = z
  .object({
    street: text(200),
    building_no: optionalText(20),
    district: optionalText(100),
    city: text(100),
    postal_code: optionalText(20),
    /** GST State code, only in India. */
    state: optionalText(2),
    country,
  })
  .superRefine((a, issues) =>
    countryRules(a.country).checkAddress(a, (ok, part, message) => {
      if (!ok) issues.addIssue({ code: "custom", path: [part], message });
    }),
  );

const prefix = z.string().regex(/^[A-Z]{1,4}$/, "1 to 4 letters A-Z");
const paymentTermsDays = z.number().int().min(0).max(365);
const books = {
  legalName: text(200),
  legalNameAr: opt(text(200)),
  country,
  address: financeAddress,
  addressAr: financeAddress.nullable().optional(),
  taxNumber: opt(text(50)),
  idType: opt(text(20)),
  idNumber: opt(text(50)),
  phone: opt(text(50)),
  email: opt(z.string().trim().toLowerCase().pipe(z.email().max(254))),
  /** India: the company must register its invoices with the e-invoice portal. Setup needs an answer from a company with a GSTIN. */
  einvoiceRequired: z.boolean().optional(),
  /** India: the statement that the company has no GSTIN. Not saved: saved books without a GSTIN mean the same. */
  notRegistered: z.boolean().optional(),
};

export const setupBooksInput = z.object({
  ...books,
  paymentTermsDays: paymentTermsDays.default(30),
  invoicePrefix: prefix.default("INV"),
  creditNotePrefix: prefix.default("CN"),
  quotePrefix: prefix.default("QT"),
  /** Missing: setupBooks takes the first free one. */
  debitNotePrefix: blankable(prefix),
});
export type SetupBooksInput = z.input<typeof setupBooksInput>;

export const updateBooksInput = z
  .object({ ...books, paymentTermsDays, invoicePrefix: prefix, creditNotePrefix: prefix, quotePrefix: prefix, debitNotePrefix: prefix, lockDate: calendarDate.nullable() })
  .partial();
export type UpdateBooksInput = z.input<typeof updateBooksInput>;

export const setFirstNumberInput = z.object({
  kind: z.enum(["invoice", "credit_note", "debit_note", "quote"]),
  /** The year in which the financial year starts. */
  fiscalYear: z.number().int().min(1900).max(9999),
  /** A series ends at 999999 (nextNumber). The limit leaves room for at least 100,000 documents. */
  firstNumber: z.number().int().min(1).max(899_999),
});
export type SetFirstNumberInput = z.input<typeof setFirstNumberInput>;

const accountNames = { code: text(20), name: text(120), nameAr: opt(text(120)) };
export const createAccountInput = z
  .object({ ...accountNames, type: z.enum(["asset", "liability", "equity", "income", "expense"]), isPaymentAccount: z.boolean().default(false) })
  .refine((a) => a.type === "asset" || !a.isPaymentAccount, { path: ["isPaymentAccount"], message: "only an asset can be a payment account" });
export type CreateAccountInput = z.input<typeof createAccountInput>;

export const updateAccountInput = z.object({ id: z.uuid(), ...z.object(accountNames).partial().shape });
export type UpdateAccountInput = z.input<typeof updateAccountInput>;

const MAX_OPENING = 999_999_999_999_999n; // minor units, as the amount fields of the app
export const setOpeningBalanceInput = z.object({
  accountId: z.uuid(),
  date: calendarDate,
  /** Base currency, minor units: positive is debit, negative is credit, 0 removes the opening balance. */
  amount: z.bigint().min(-MAX_OPENING).max(MAX_OPENING),
  /** The opening entry that the user saw, or null. */
  expectedEntryId: z.uuid().nullable(),
});
export type SetOpeningBalanceInput = z.input<typeof setOpeningBalanceInput>;

export const listJournalInput = z.object({ cursor: z.string().max(256).optional(), limit: z.number().int().min(1).max(100).default(50) });
