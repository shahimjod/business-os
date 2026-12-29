export const FINANCE_BOOKS_CREATED = "finance.books.created";
export const FINANCE_BOOKS_UPDATED = "finance.books.updated";
export const FINANCE_FIRST_NUMBER_SET = "finance.number_series.first_number_set";
export const FINANCE_ACCOUNT_CREATED = "finance.account.created";
export const FINANCE_ACCOUNT_UPDATED = "finance.account.updated";
export const FINANCE_ACCOUNT_ARCHIVED = "finance.account.archived";

/** `changed` (field names) is set on finance.books.updated only. */
export type FinanceBooksEvent = { tenantId: string; changed?: string[] };
export type FinanceFirstNumberSet = { tenantId: string; kind: "invoice" | "credit_note" | "quote"; fiscalYear: number };
export type FinanceAccountEvent = { tenantId: string; accountId: string };
