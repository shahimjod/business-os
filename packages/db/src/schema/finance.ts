import { sql } from "drizzle-orm";
import { bigint, boolean, char, check, date, foreignKey, index, integer, jsonb, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tenantId } from "./_helpers";
import { user } from "./auth";
import { currencies } from "./settings";

const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const currency = (name: string) => char(name, { length: 3 }).notNull().references(() => currencies.code);

/** Address of a seller or customer in the parts that a Saudi invoice needs. Not the Directory's `PostalAddress`, which has free lines. */
export type FinanceAddress = {
  street: string;
  building_no?: string;
  district?: string;
  city: string;
  postal_code?: string;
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
  },
  (t) => [
    unique("finance_settings_tenant_uq").on(t.tenantId),
    check("finance_settings_country_chk", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check("finance_settings_address_chk", sql`jsonb_typeof(${t.address}) = 'object' and jsonb_typeof(${t.addressAr}) = 'object'`),
    check("finance_settings_fiscal_month_chk", sql`${t.fiscalYearStartMonth} between 1 and 12`),
    check("finance_settings_payment_terms_chk", sql`${t.paymentTermsDays} between 0 and 365`),
    check("finance_settings_prefix_chk", sql`${t.invoicePrefix} ~ '^[A-Z]{1,4}$' and ${t.creditNotePrefix} ~ '^[A-Z]{1,4}$' and ${t.quotePrefix} ~ '^[A-Z]{1,4}$'`),
    check(
      "finance_settings_prefixes_differ_chk",
      sql`${t.invoicePrefix} <> ${t.creditNotePrefix} and ${t.invoicePrefix} <> ${t.quotePrefix} and ${t.creditNotePrefix} <> ${t.quotePrefix}`,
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
    kind: text("kind", { enum: ["journal", "invoice", "credit_note", "quote"] }).notNull(),
    /** The year in which the financial year starts. */
    fiscalYear: smallint("fiscal_year").notNull(),
    nextNumber: integer("next_number").notNull(),
  },
  (t) => [
    unique("number_series_tenant_kind_year_uq").on(t.tenantId, t.kind, t.fiscalYear),
    check("number_series_kind_chk", sql`${t.kind} in ('journal','invoice','credit_note','quote')`),
    check("number_series_year_chk", sql`${t.fiscalYear} between 1000 and 9999`),
    check("number_series_next_chk", sql`${t.nextNumber} >= 1`),
  ],
);
