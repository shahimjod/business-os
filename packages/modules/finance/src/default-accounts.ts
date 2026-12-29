import type { ledgerAccounts } from "@orbit/db";

type DefaultAccount = Pick<typeof ledgerAccounts.$inferInsert, "code" | "name" | "type" | "systemKey" | "isPaymentAccount"> & { nameAr: string };

/** Accounts with a system key are found by it in postings and reports, so they cannot be archived. The key never changes. */
export const DEFAULT_ACCOUNTS: DefaultAccount[] = [
  { code: "1000", name: "Bank", nameAr: "البنك", type: "asset", isPaymentAccount: true },
  { code: "1010", name: "Cash", nameAr: "الصندوق", type: "asset", isPaymentAccount: true },
  { code: "1100", name: "Accounts receivable", nameAr: "الذمم المدينة", type: "asset", systemKey: "receivable" },
  { code: "1200", name: "VAT on purchases", nameAr: "ضريبة القيمة المضافة على المشتريات", type: "asset", systemKey: "vat_purchases" },
  { code: "2100", name: "VAT on sales", nameAr: "ضريبة القيمة المضافة على المبيعات", type: "liability", systemKey: "vat_sales" },
  { code: "2200", name: "Zakat payable", nameAr: "الزكاة المستحقة", type: "liability", systemKey: "zakat_payable" },
  { code: "3000", name: "Capital", nameAr: "رأس المال", type: "equity" },
  { code: "3100", name: "Retained earnings", nameAr: "الأرباح المبقاة", type: "equity", systemKey: "retained_earnings" },
  { code: "3900", name: "Opening balance", nameAr: "الأرصدة الافتتاحية", type: "equity", systemKey: "opening_balance" },
  { code: "4000", name: "Sales", nameAr: "المبيعات", type: "income" },
  { code: "5000", name: "Cost of sales", nameAr: "تكلفة المبيعات", type: "expense" },
  { code: "6000", name: "General expenses", nameAr: "المصروفات العمومية", type: "expense" },
  { code: "6900", name: "Rounding differences", nameAr: "فروق التقريب", type: "expense", systemKey: "rounding" },
];
