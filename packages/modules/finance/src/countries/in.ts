import { DEFAULT_ACCOUNTS } from "../default-accounts";
import { GST_STATES, parseGstin } from "./gstin";
import type { CountryRules } from "./index";

const plain = { inclusive: false, compound: false, reverseCharge: false };
/** VAT and zakat, which India does not have. */
const NOT_IN_INDIA = ["1200", "2100", "2200"];

export const india: CountryRules = {
  checkAddress(a, need) {
    need(GST_STATES.some((s) => s.code === a.state && s.code !== "96"), "state", "the GST code of a State"); // 96 is abroad
    need(/^[1-9]\d{5}$/.test(a.postal_code ?? ""), "postal_code", "a PIN code of 6 digits");
  },
  checkBooks(b, need) {
    need(b.baseCurrency === "INR", "country", "Indian books need INR as the currency of the organization");
    need(b.fiscalYearStartMonth === 4, "country", "Indian books need a financial year that starts in April");
    need(b.address.country === "IN", "address", "must be in India");
    if (!b.taxNumber) {
      need(b.notRegistered, "taxNumber", "a GSTIN, or the statement that the company is not registered");
      need(!b.einvoiceRequired, "einvoiceRequired", "only a company with a GSTIN issues e-invoices");
      return;
    }
    const gst = parseGstin(b.taxNumber);
    need(gst?.gstin === b.taxNumber, "taxNumber", "15 digits and capital letters with a valid check character");
    need(!gst || gst.stateCode === b.address.state, "taxNumber", "belongs to another State than the address");
    need(!b.notRegistered, "taxNumber", "a company that is not registered has no GSTIN");
    need(b.einvoiceRequired !== undefined, "einvoiceRequired", "must be answered");
  },
  // Old invoices show this registration, and their tax depends on its State.
  fixedAfterIssue: (before, after) => [
    ...(before.taxNumber && after.taxNumber !== before.taxNumber ? ["taxNumber"] : []),
    ...(after.address.state !== before.address.state ? ["address.state"] : []),
  ],
  defaultAccounts: [
    ...DEFAULT_ACCOUNTS.filter((a) => !NOT_IN_INDIA.includes(a.code)).map((a) => ({ ...a, nameAr: null })),
    { code: "1210", name: "Input CGST", type: "asset", systemKey: "gst_input_cgst" },
    { code: "1220", name: "Input SGST/UTGST", type: "asset", systemKey: "gst_input_sgst" },
    { code: "1230", name: "Input IGST", type: "asset", systemKey: "gst_input_igst" },
    { code: "1300", name: "TDS receivable", type: "asset", systemKey: "tds_receivable", isPaymentAccount: true },
    { code: "2110", name: "Output CGST", type: "liability", systemKey: "gst_output_cgst" },
    { code: "2120", name: "Output SGST/UTGST", type: "liability", systemKey: "gst_output_sgst" },
    { code: "2130", name: "Output IGST", type: "liability", systemKey: "gst_output_igst" },
  ],
  defaultTaxRates: [
    { name: "GST 5%", rateBps: 500, category: "standard", ...plain },
    { name: "GST 18%", rateBps: 1800, category: "standard", ...plain },
    { name: "GST 40%", rateBps: 4000, category: "standard", ...plain },
    { name: "Nil rated", rateBps: 0, category: "zero", ...plain },
    { name: "Exempt", rateBps: 0, category: "exempt", ...plain },
    { name: "Export or SEZ under LUT", rateBps: 0, category: "zero", exemptionCode: "LUT", ...plain },
  ],
};
