import { DEFAULT_ACCOUNTS } from "../default-accounts";
import type { CountryRules } from "./index";

const plain = { inclusive: false, compound: false, reverseCharge: false };

export const saudiArabia: CountryRules = {
  checkAddress(a, need) {
    for (const part of ["building_no", "district", "postal_code"] as const) need(a[part], part, "required in Saudi Arabia");
    need(!a.state, "state", "only in India");
  },
  checkBooks(b, need) {
    need(b.baseCurrency === "SAR", "country", "Saudi books need SAR as the currency of the organization");
    need(b.legalNameAr, "legalNameAr", "required for Saudi books");
    need(b.addressAr, "addressAr", "required for Saudi books");
    need(/^3\d{13}3$/.test(b.taxNumber ?? ""), "taxNumber", "15 digits, starting and ending with 3");
    need(b.idNumber, "idNumber", "required for Saudi books");
    need(b.address.country === "SA", "address", "must be in Saudi Arabia");
    need(!b.addressAr || b.addressAr.country === "SA", "addressAr", "must be in Saudi Arabia");
  },
  fixedAfterIssue: () => [],
  defaultAccounts: DEFAULT_ACCOUNTS,
  defaultTaxRates: [
    { name: "VAT 15%", rateBps: 1500, category: "standard", ...plain },
    { name: "Export of goods 0%", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-32", ...plain },
    { name: "Export of services 0%", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-33", ...plain },
  ],
};
