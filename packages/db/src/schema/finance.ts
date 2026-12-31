import { sql } from "drizzle-orm";
import { bigint, boolean, char, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";
import { deals } from "./crm";
import { companies, people } from "./directory";
import { currencies, taxRates } from "./settings";

const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const currency = (name: string) => char(name, { length: 3 }).notNull().references(() => currencies.code);

/** Address of a seller or customer in the parts that a Saudi invoice needs. Not the Directory's `PostalAddress`, which has free lines. */
export type FinanceAddress = {
  street: string;
  building_no?: string;
  district?: string;
  city: string;
  postal_code?: string;
  /** GST State code, only in India. */
  state?: string;
  /** ISO 3166-1 alpha-2 */
  country: string;
};

/** One row per tenant: its books exist. `base_currency` and `fiscal_year_start_month` never change (column grants in 0024). */
export const financeSettings = pgTable(
  "finance_settings",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    legalName: text("legal_name").notNull(),
    legalNameAr: text("legal_name_ar"),
    country: char("country", { length: 2 }).notNull(),
    address: jsonb("address").$type<FinanceAddress>().notNull(),
    addressAr: jsonb("address_ar").$type<FinanceAddress>(),
    taxNumber: text("tax_number"),
    idType: text("id_type"),
    idNumber: text("id_number"),
    baseCurrency: currency("base_currency"),
    fiscalYearStartMonth: smallint("fiscal_year_start_month").notNull(),
    lockDate: date("lock_date", { mode: "string" }),
    paymentTermsDays: integer("payment_terms_days").notNull(),
    invoicePrefix: text("invoice_prefix").notNull(),
    creditNotePrefix: text("credit_note_prefix").notNull(),
    quotePrefix: text("quote_prefix").notNull(),
    debitNotePrefix: text("debit_note_prefix").notNull(),
    /** India: the company must register its invoices with the e-invoice portal. */
    einvoiceRequired: boolean("einvoice_required").notNull().default(false),
    phone: text("phone"),
    email: text("email"),
  },
  (t) => [
    unique("finance_settings_tenant_uq").on(t.tenantId),
    check("finance_settings_country_chk", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check("finance_settings_address_chk", sql`jsonb_typeof(${t.address}) = 'object' and jsonb_typeof(${t.addressAr}) = 'object'`),
    check("finance_settings_fiscal_month_chk", sql`${t.fiscalYearStartMonth} between 1 and 12`),
    check("finance_settings_payment_terms_chk", sql`${t.paymentTermsDays} between 0 and 365`),
    check("finance_settings_prefix_chk", sql`${t.invoicePrefix} ~ '^[A-Z]{1,4}$' and ${t.creditNotePrefix} ~ '^[A-Z]{1,4}$' and ${t.quotePrefix} ~ '^[A-Z]{1,4}$' and ${t.debitNotePrefix} ~ '^[A-Z]{1,4}$'`),
    check(
      "finance_settings_prefixes_differ_chk",
      sql`${t.invoicePrefix} <> ${t.creditNotePrefix} and ${t.invoicePrefix} <> ${t.quotePrefix} and ${t.creditNotePrefix} <> ${t.quotePrefix} and ${t.debitNotePrefix} not in (${t.invoicePrefix}, ${t.creditNotePrefix}, ${t.quotePrefix})`,
    ),
  ],
);

/** `type`, `system_key` and `is_payment_account` never change (column grants in 0024). */
export const ledgerAccounts = pgTable(
  "ledger_accounts",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    type: text("type", { enum: ["asset", "liability", "equity", "income", "expense"] }).notNull(),
    systemKey: text("system_key"),
    isPaymentAccount: boolean("is_payment_account").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    unique("ledger_accounts_tenant_id_id_uq").on(t.tenantId, t.id),
    unique("ledger_accounts_tenant_code_uq").on(t.tenantId, t.code),
    unique("ledger_accounts_tenant_system_key_uq").on(t.tenantId, t.systemKey),
    check("ledger_accounts_code_chk", sql`length(${t.code}) between 1 and 20`),
    check("ledger_accounts_name_chk", sql`length(${t.name}) between 1 and 120 and length(${t.nameAr}) between 1 and 120`),
    check("ledger_accounts_type_chk", sql`${t.type} in ('asset','liability','equity','income','expense')`),
    check("ledger_accounts_payment_chk", sql`${t.type} = 'asset' or not ${t.isPaymentAccount}`),
  ],
);

/** Insert only. Migration 0024 checks at commit that the lines match `line_count` and `total` and add up to 0. */
export const journalEntries = pgTable(
  "journal_entries",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    entryNo: text("entry_no").notNull(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    currency: currency("currency"),
    sourceType: text("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    reversesEntryId: uuid("reverses_entry_id"),
    memo: text("memo"),
    createdBy: text("created_by").notNull().references(() => user.id),
    lineCount: integer("line_count").notNull(),
    total: bigint("total", { mode: "bigint" }).notNull(),
  },
  (t) => [
    unique("journal_entries_tenant_id_id_uq").on(t.tenantId, t.id),
    unique("journal_entries_tenant_entry_no_uq").on(t.tenantId, t.entryNo),
    unique("journal_entries_tenant_source_uq").on(t.tenantId, t.sourceType, t.sourceId),
    unique("journal_entries_tenant_reverses_uq").on(t.tenantId, t.reversesEntryId),
    foreignKey({ name: "journal_entries_tenant_reverses_fk", columns: [t.tenantId, t.reversesEntryId], foreignColumns: [t.tenantId, t.id] }),
    index("journal_entries_tenant_date_idx").on(t.tenantId, t.entryDate, t.id),
    check("journal_entries_line_count_chk", sql`${t.lineCount} >= 2`),
    check("journal_entries_total_chk", sql`${t.total} > 0`),
    check("journal_entries_memo_chk", sql`length(${t.memo}) <= 500`),
  ],
);

/** Insert only. `amount` is in the base currency: positive is debit, negative is credit. */
export const journalLines = pgTable(
  "journal_lines",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    entryId: uuid("entry_id").notNull(),
    accountId: uuid("account_id").notNull(),
    position: integer("position").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    currency: currency("currency"),
    currencyAmount: bigint("currency_amount", { mode: "bigint" }).notNull(),
  },
  (t) => [
    unique("journal_lines_tenant_entry_account_uq").on(t.tenantId, t.entryId, t.accountId),
    foreignKey({ name: "journal_lines_tenant_entry_fk", columns: [t.tenantId, t.entryId], foreignColumns: [journalEntries.tenantId, journalEntries.id] }),
    foreignKey({ name: "journal_lines_tenant_account_fk", columns: [t.tenantId, t.accountId], foreignColumns: [ledgerAccounts.tenantId, ledgerAccounts.id] }),
    index("journal_lines_tenant_account_idx").on(t.tenantId, t.accountId),
    check("journal_lines_amount_chk", sql`${t.amount} <> 0`),
  ],
);

/** The next number of each series. Locked by its writer, so numbers have no gaps. */
export const numberSeries = pgTable(
  "number_series",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    kind: text("kind", { enum: ["journal", "invoice", "credit_note", "debit_note", "quote"] }).notNull(),
    /** The year in which the financial year starts. */
    fiscalYear: smallint("fiscal_year").notNull(),
    nextNumber: integer("next_number").notNull(),
  },
  (t) => [
    unique("number_series_tenant_kind_year_uq").on(t.tenantId, t.kind, t.fiscalYear),
    check("number_series_kind_chk", sql`${t.kind} in ('journal','invoice','credit_note','debit_note','quote')`),
    check("number_series_year_chk", sql`${t.fiscalYear} between 1000 and 9999`),
    check("number_series_next_chk", sql`${t.nextNumber} >= 1`),
  ],
);

/** The seller as printed on the document. Missing values are left out. */
export type DocumentSeller = {
  legal_name: string;
  legal_name_ar?: string;
  address: FinanceAddress;
  address_ar?: FinanceAddress;
  tax_number?: string;
  id_type?: string;
  id_number?: string;
  phone?: string;
  email?: string;
};

/** The customer as printed on the document. Missing values are left out. */
export type DocumentCustomer = {
  name: string;
  name_ar?: string;
  address?: FinanceAddress;
  address_ar?: FinanceAddress;
  tax_number?: string;
  id_type?: string;
  id_number?: string;
  email?: string;
};

/** What an invoice needs to know about a customer beyond the Directory. */
export const customerBillingProfiles = pgTable(
  "customer_billing_profiles",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    companyId: uuid("company_id"),
    personId: uuid("person_id"),
    nameAr: text("name_ar"),
    taxNumber: text("tax_number"),
    idType: text("id_type"),
    idNumber: text("id_number"),
    email: text("email"),
    address: jsonb("address").$type<FinanceAddress>(),
    addressAr: jsonb("address_ar").$type<FinanceAddress>(),
    paymentTermsDays: integer("payment_terms_days"),
  },
  (t) => [
    unique("customer_billing_profiles_tenant_company_uq").on(t.tenantId, t.companyId),
    unique("customer_billing_profiles_tenant_person_uq").on(t.tenantId, t.personId),
    foreignKey({ name: "customer_billing_profiles_tenant_company_fk", columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
    foreignKey({ name: "customer_billing_profiles_tenant_person_fk", columns: [t.tenantId, t.personId], foreignColumns: [people.tenantId, people.id] }),
    check("customer_billing_profiles_customer_chk", sql`num_nonnulls(${t.companyId}, ${t.personId}) = 1`),
    check("customer_billing_profiles_address_chk", sql`jsonb_typeof(${t.address}) = 'object' and jsonb_typeof(${t.addressAr}) = 'object'`),
    check("customer_billing_profiles_payment_terms_chk", sql`${t.paymentTermsDays} between 0 and 365`),
  ],
);

/**
 * Invoices, credit notes, debit notes and quotes. Triggers in 0025: `type` and `original_id` never change, and an issued document only
 * changes its `balance_due`. Quotes are never "issued".
 */
export const salesDocuments = pgTable(
  "sales_documents",
  {
    id: id(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    tenantId: tenantId(),
    type: text("type", { enum: ["invoice", "credit_note", "debit_note", "quote"] }).notNull(),
    status: text("status", { enum: ["draft", "issued", "sent", "accepted", "declined"] }).notNull().default("draft"),
    number: text("number"),
    companyId: uuid("company_id"),
    personId: uuid("person_id"),
    /** The invoice of a note, or the debit note that a credit note corrects. */
    originalId: uuid("original_id"),
    quoteId: uuid("quote_id"),
    reason: text("reason"),
    dealId: uuid("deal_id"),
    issueDate: date("issue_date", { mode: "string" }),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    supplyDate: date("supply_date", { mode: "string" }),
    dueDate: date("due_date", { mode: "string" }),
    validUntil: date("valid_until", { mode: "string" }),
    currency: currency("currency"),
    net: bigint("net", { mode: "bigint" }).notNull().default(sql`0`), // sql: drizzle-kit cannot serialise a bigint literal
    tax: bigint("tax", { mode: "bigint" }).notNull().default(sql`0`),
    total: bigint("total", { mode: "bigint" }).notNull().default(sql`0`),
    /** 0 except on credit notes. A rule of the service: Indian invoices may need rounding to rupees later. */
    rounding: bigint("rounding", { mode: "bigint" }).notNull().default(sql`0`),
    /** Open amount of an issued invoice or debit note, negative when we owe the customer. Empty on everything else. */
    balanceDue: bigint("balance_due", { mode: "bigint" }),
    /** In India the State code, 96 for abroad. Empty elsewhere. */
    placeOfSupply: text("place_of_supply"),
    supplyType: text("supply_type", { enum: ["domestic", "export", "sez"] }).notNull().default("domestic"),
    /** The tax is CGST + SGST: two equal halves. */
    taxSplit: boolean("tax_split").notNull().default(false),
    deliveryAddress: jsonb("delivery_address").$type<FinanceAddress>(),
    seller: jsonb("seller").$type<DocumentSeller>(),
    customer: jsonb("customer").$type<DocumentCustomer>(),
    notes: text("notes"),
    terms: text("terms"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    unique("sales_documents_tenant_id_id_uq").on(t.tenantId, t.id),
    // Across all types: two types can never give the same number (D18).
    unique("sales_documents_tenant_number_uq").on(t.tenantId, t.number),
    unique("sales_documents_tenant_quote_uq").on(t.tenantId, t.quoteId),
    foreignKey({ name: "sales_documents_tenant_company_fk", columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }).onDelete("restrict"),
    foreignKey({ name: "sales_documents_tenant_person_fk", columns: [t.tenantId, t.personId], foreignColumns: [people.tenantId, people.id] }).onDelete("restrict"),
    foreignKey({ name: "sales_documents_tenant_original_fk", columns: [t.tenantId, t.originalId], foreignColumns: [t.tenantId, t.id] }),
    foreignKey({ name: "sales_documents_tenant_quote_fk", columns: [t.tenantId, t.quoteId], foreignColumns: [t.tenantId, t.id] }),
    foreignKey({ name: "sales_documents_tenant_deal_fk", columns: [t.tenantId, t.dealId], foreignColumns: [deals.tenantId, deals.id] }),
    index("sales_documents_tenant_type_date_idx").on(t.tenantId, t.type, t.issueDate, t.id),
    index("sales_documents_tenant_company_idx").on(t.tenantId, t.companyId),
    index("sales_documents_tenant_person_idx").on(t.tenantId, t.personId),
    index("sales_documents_tenant_original_idx").on(t.tenantId, t.originalId),
    index("sales_documents_tenant_deal_idx").on(t.tenantId, t.dealId),
    index("sales_documents_tenant_open_idx").on(t.tenantId, t.dueDate, t.id).where(sql`${t.balanceDue} <> 0`),
    check("sales_documents_type_chk", sql`${t.type} in ('invoice','credit_note','debit_note','quote')`),
    check(
      "sales_documents_status_chk",
      sql`case when ${t.type} = 'quote' then ${t.status} in ('draft','sent','accepted','declined') else ${t.status} in ('draft','issued') end`,
    ),
    check("sales_documents_number_chk", sql`${t.number} ~ '^[A-Z0-9/-]{1,16}$'`),
    // A new quote may still look for its customer (FIN-9), so only a draft may have none.
    check("sales_documents_customer_chk", sql`num_nonnulls(${t.companyId}, ${t.personId}) = 1 or (${t.status} = 'draft' and num_nonnulls(${t.companyId}, ${t.personId}) = 0)`),
    check("sales_documents_original_chk", sql`(${t.type} in ('credit_note','debit_note')) = (${t.originalId} is not null)`),
    check("sales_documents_reason_chk", sql`${t.type} not in ('credit_note','debit_note') or coalesce(${t.reason}, '') ~ '[^[:space:]]'`),
    check("sales_documents_quote_chk", sql`${t.quoteId} is null or ${t.type} = 'invoice'`),
    check("sales_documents_total_chk", sql`${t.total} = ${t.net} + ${t.tax} and ${t.net} >= 0 and ${t.tax} >= 0`),
    check("sales_documents_balance_chk", sql`(${t.balanceDue} is not null) = (${t.status} = 'issued' and ${t.type} in ('invoice','debit_note'))`),
    check("sales_documents_issued_chk", sql`${t.status} <> 'issued' or num_nulls(${t.number}, ${t.issueDate}, ${t.issuedAt}, ${t.seller}, ${t.customer}) = 0`),
    check("sales_documents_draft_chk", sql`case when ${t.status} = 'draft' then ${t.number} is null else ${t.archivedAt} is null end`),
    check("sales_documents_supply_chk", sql`${t.supplyType} in ('domestic','export','sez') and ${t.placeOfSupply} ~ '^[A-Z0-9]{2,6}$'`),
    check("sales_documents_split_chk", sql`not ${t.taxSplit} or (${t.placeOfSupply} is not null and ${t.supplyType} = 'domestic')`),
    check(
      "sales_documents_json_chk",
      sql`jsonb_typeof(${t.seller}) = 'object' and jsonb_typeof(${t.customer}) = 'object' and jsonb_typeof(${t.deliveryAddress}) = 'object'`,
    ),
  ],
);

/** Frozen with its document (trigger in 0025). The `tax_*` columns are a copy of the rate: rates can be edited later. */
export const salesDocumentLines = pgTable(
  "sales_document_lines",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    documentId: uuid("document_id").notNull(),
    position: integer("position").notNull(),
    description: text("description").notNull(),
    descriptionAr: text("description_ar"),
    quantity: numeric("quantity", { precision: 18, scale: 6 }).notNull(),
    unit: text("unit"),
    /** In India the HSN or SAC code. */
    itemCode: text("item_code"),
    /** Without tax. */
    unitPrice: bigint("unit_price", { mode: "bigint" }).notNull(),
    accountId: uuid("account_id").notNull(),
    net: bigint("net", { mode: "bigint" }).notNull(),
    /** The line of the invoice that a note corrects. */
    originalLineId: uuid("original_line_id"),
    taxRateId: uuid("tax_rate_id"),
    taxName: text("tax_name"),
    /** The real rate, also with reverse charge: the returns need it. */
    taxRateBps: integer("tax_rate_bps"),
    taxCategory: text("tax_category", { enum: ["standard", "zero", "exempt", "out_of_scope"] }),
    taxExemptionCode: text("tax_exemption_code"),
    taxReverseCharge: boolean("tax_reverse_charge").notNull().default(false),
  },
  (t) => [
    unique("sales_document_lines_tenant_id_id_uq").on(t.tenantId, t.id),
    foreignKey({ name: "sales_document_lines_tenant_document_fk", columns: [t.tenantId, t.documentId], foreignColumns: [salesDocuments.tenantId, salesDocuments.id] }),
    foreignKey({ name: "sales_document_lines_tenant_account_fk", columns: [t.tenantId, t.accountId], foreignColumns: [ledgerAccounts.tenantId, ledgerAccounts.id] }),
    foreignKey({ name: "sales_document_lines_tenant_original_fk", columns: [t.tenantId, t.originalLineId], foreignColumns: [t.tenantId, t.id] }),
    foreignKey({ name: "sales_document_lines_tenant_tax_rate_fk", columns: [t.tenantId, t.taxRateId], foreignColumns: [taxRates.tenantId, taxRates.id] }),
    index("sales_document_lines_tenant_document_idx").on(t.tenantId, t.documentId, t.position),
    index("sales_document_lines_tenant_account_idx").on(t.tenantId, t.accountId),
    index("sales_document_lines_tenant_original_idx").on(t.tenantId, t.originalLineId),
    index("sales_document_lines_tenant_tax_rate_idx").on(t.tenantId, t.taxRateId),
    // In Postgres NaN is greater than every number.
    check("sales_document_lines_amounts_chk", sql`${t.quantity} > 0 and ${t.quantity} <> 'NaN' and ${t.unitPrice} >= 0 and ${t.net} >= 0 and ${t.taxRateBps} >= 0`),
    check("sales_document_lines_unit_chk", sql`length(${t.unit}) between 1 and 8`),
    check("sales_document_lines_item_code_chk", sql`${t.itemCode} ~ '^[A-Z0-9]{2,20}$'`),
    check("sales_document_lines_tax_category_chk", sql`${t.taxCategory} in ('standard','zero','exempt','out_of_scope')`),
  ],
);

/** The tax summary, frozen with its document (trigger in 0025). Two rates that differ only by name share one row. */
export const salesDocumentTaxes = pgTable(
  "sales_document_taxes",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    documentId: uuid("document_id").notNull(),
    category: text("category", { enum: ["standard", "zero", "exempt", "out_of_scope"] }),
    rateBps: integer("rate_bps").notNull(),
    exemptionCode: text("exemption_code"),
    reverseCharge: boolean("reverse_charge").notNull().default(false),
    taxable: bigint("taxable", { mode: "bigint" }).notNull(),
    tax: bigint("tax", { mode: "bigint" }).notNull(),
  },
  (t) => [
    unique("sales_document_taxes_tenant_key_uq").on(t.tenantId, t.documentId, t.category, t.rateBps, t.exemptionCode, t.reverseCharge).nullsNotDistinct(),
    foreignKey({ name: "sales_document_taxes_tenant_document_fk", columns: [t.tenantId, t.documentId], foreignColumns: [salesDocuments.tenantId, salesDocuments.id] }),
    check("sales_document_taxes_category_chk", sql`${t.category} in ('standard','zero','exempt','out_of_scope')`),
    check("sales_document_taxes_amounts_chk", sql`${t.rateBps} >= 0 and ${t.taxable} >= 0 and ${t.tax} >= 0`),
    check("sales_document_taxes_reverse_charge_chk", sql`not ${t.reverseCharge} or ${t.tax} = 0`),
  ],
);

/** Insert only, except `reversed_at`, which is set once (trigger in 0025). */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    kind: text("kind", { enum: ["payment", "refund"] }).notNull(),
    /** Protects against saving twice. Empty only on a withholding row that is saved together with its bank row. */
    requestId: uuid("request_id"),
    paymentDate: date("payment_date", { mode: "string" }).notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    currency: currency("currency"),
    accountId: uuid("account_id").notNull(),
    method: text("method", { enum: ["bank_transfer", "cash", "card", "other", "withholding"] }).notNull(),
    reference: text("reference"),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
  },
  (t) => [
    unique("payments_tenant_id_id_uq").on(t.tenantId, t.id),
    unique("payments_tenant_request_uq").on(t.tenantId, t.requestId),
    foreignKey({ name: "payments_tenant_account_fk", columns: [t.tenantId, t.accountId], foreignColumns: [ledgerAccounts.tenantId, ledgerAccounts.id] }),
    index("payments_tenant_date_idx").on(t.tenantId, t.paymentDate, t.id),
    index("payments_tenant_account_idx").on(t.tenantId, t.accountId),
    check("payments_kind_chk", sql`${t.kind} in ('payment','refund')`),
    check("payments_method_chk", sql`${t.method} in ('bank_transfer','cash','card','other','withholding')`),
    check("payments_amount_chk", sql`${t.amount} > 0`),
    check("payments_request_chk", sql`${t.requestId} is not null or ${t.method} = 'withholding'`),
  ],
);

/** Insert only: which documents a payment pays, one row per document. */
export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: id(),
    createdAt: createdAt(),
    tenantId: tenantId(),
    paymentId: uuid("payment_id").notNull(),
    documentId: uuid("document_id").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
  },
  (t) => [
    unique("payment_allocations_tenant_payment_document_uq").on(t.tenantId, t.paymentId, t.documentId),
    foreignKey({ name: "payment_allocations_tenant_payment_fk", columns: [t.tenantId, t.paymentId], foreignColumns: [payments.tenantId, payments.id] }),
    foreignKey({ name: "payment_allocations_tenant_document_fk", columns: [t.tenantId, t.documentId], foreignColumns: [salesDocuments.tenantId, salesDocuments.id] }),
    index("payment_allocations_tenant_document_idx").on(t.tenantId, t.documentId),
    check("payment_allocations_amount_chk", sql`${t.amount} > 0`),
  ],
);
