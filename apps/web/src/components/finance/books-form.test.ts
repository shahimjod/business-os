import { describe, expect, it, vi } from "vitest";
import { t } from "@orbit/core/i18n";
import { booksInput, currentFiscalYear, diffBooks, emptyBooksForm, fieldText, numberPreview, toBooksForm } from "./books-form";

vi.mock("@/components/money", () => import("../money"));

const address = { street: "King Fahd Rd", building_no: "1234", district: "Olaya", city: "Riyadh", postal_code: "12345", state: "" };
const saudi = { ...emptyBooksForm, country: "SA", legalName: "Acme", legalNameAr: "أكمي", address, addressAr: { ...address, city: "الرياض" }, taxNumber: "300000000000003", idNumber: "1010" };

const indian = {
  ...emptyBooksForm,
  country: "IN",
  legalName: "Test Pvt Ltd",
  address: { street: "1 MG Road", building_no: "", district: "", city: "Bengaluru", postal_code: "560001", state: "29" },
  taxNumber: "29ABCDE1234F1ZW",
  einvoiceRequired: "no",
};

describe("booksInput for India", () => {
  it("sends State, GSTIN and the answer on e-invoices", () => {
    expect(booksInput(indian)).toMatchObject({ address: { state: "29", country: "IN" }, taxNumber: "29ABCDE1234F1ZW", notRegistered: false, einvoiceRequired: false });
    expect(booksInput({ ...indian, einvoiceRequired: "yes" }).einvoiceRequired).toBe(true);
    expect(booksInput({ ...indian, einvoiceRequired: "" }).einvoiceRequired).toBeUndefined(); // not answered: the server refuses
  });
  it("sends the statement instead of a GSTIN typed before", () => {
    expect(booksInput({ ...indian, gst: "unregistered", einvoiceRequired: "yes" })).toMatchObject({ taxNumber: "", notRegistered: true, einvoiceRequired: false });
  });
  it("sends nothing of it for another country", () => {
    const input = booksInput({ ...indian, gst: "unregistered", country: "DE" });
    expect([input.address.state, input.notRegistered, input.einvoiceRequired, input.taxNumber]).toEqual(["", undefined, undefined, "29ABCDE1234F1ZW"]);
  });
  it("sends only what changed, also when a company registers", () => {
    const saved = { ...booksInput(indian), legalNameAr: null, addressAr: null, idType: null, idNumber: null, einvoiceRequired: false, debitNotePrefix: "DN" };
    const base = toBooksForm(saved);
    expect(base).toMatchObject({ gst: "registered", address: { state: "29" }, einvoiceRequired: "no" });
    expect(diffBooks(base, base)).toEqual({});
    expect(diffBooks(base, { ...base, einvoiceRequired: "yes", phone: "080 1234 5678" })).toEqual({ einvoiceRequired: true, phone: "080 1234 5678" });
    const unregistered = toBooksForm({ ...saved, taxNumber: null });
    expect(unregistered).toMatchObject({ gst: "unregistered", einvoiceRequired: "" }); // the saved false is no answer
    expect(diffBooks(unregistered, { ...unregistered, legalName: "New" })).toEqual({ legalName: "New" });
    const registers = { ...unregistered, gst: "registered", taxNumber: "29ABCDE1234F1ZW" };
    expect(diffBooks(unregistered, registers)).toStrictEqual({ taxNumber: "29ABCDE1234F1ZW", notRegistered: false, einvoiceRequired: undefined }); // the server asks for it
    expect(diffBooks(unregistered, { ...registers, einvoiceRequired: "no" })).toEqual({ taxNumber: "29ABCDE1234F1ZW", notRegistered: false, einvoiceRequired: false });
    // False goes along even if the page showed "No": somebody may have saved "Yes" in the meantime.
    for (const shown of ["yes", "no"]) {
      expect(diffBooks({ ...base, einvoiceRequired: shown }, { ...base, einvoiceRequired: shown, gst: "unregistered" })).toEqual({ taxNumber: "", notRegistered: true, einvoiceRequired: false });
    }
  });
});

describe("booksInput", () => {
  it("sends the country with both addresses", () => {
    expect(booksInput(saudi)).toMatchObject({ country: "SA", address: { ...address, country: "SA" }, addressAr: { city: "الرياض", country: "SA" }, idType: "CRN", paymentTermsDays: 30, lockDate: null });
  });
  it("sends an empty Arabic address for Saudi Arabia, so that the server names each missing part", () => {
    expect(booksInput({ ...saudi, addressAr: emptyBooksForm.addressAr }).addressAr).toMatchObject({ street: "", country: "SA" });
  });
  it("leaves the hidden Saudi fields unchanged for another country", () => {
    const input = booksInput({ ...saudi, country: "DE" });
    expect([input.legalNameAr, input.addressAr, input.idType]).toEqual([undefined, undefined, undefined]);
  });
  it("does not turn blank or odd payment terms into a number", () => {
    for (const days of ["", " ", "1.5", "-1", "1e2"]) expect(booksInput({ ...saudi, paymentTermsDays: days }).paymentTermsDays).toBeNaN();
    expect(booksInput({ ...saudi, paymentTermsDays: " 14 " }).paymentTermsDays).toBe(14);
  });
  it("sends the debit note prefix, blank until the user fills it in, so that setup chooses one", () => {
    expect(booksInput(saudi).debitNotePrefix).toBe("");
    expect(booksInput({ ...saudi, debitNotePrefix: "DBN" }).debitNotePrefix).toBe("DBN");
  });
  it("fills the form from saved books and back", () => {
    const books = { ...booksInput(saudi), legalNameAr: "أكمي", taxNumber: null, idType: "OTH", phone: null, email: null, einvoiceRequired: false, debitNotePrefix: "DBN", lockDate: "2026-01-31" };
    const form = toBooksForm({ ...books, addressAr: null, idNumber: null });
    expect(form).toMatchObject({ taxNumber: "", idNumber: "", idType: "OTH", debitNotePrefix: "DBN", lockDate: "2026-01-31", paymentTermsDays: "30", addressAr: emptyBooksForm.addressAr });
    expect(booksInput(form).lockDate).toBe("2026-01-31");
  });
});

describe("diffBooks", () => {
  const base = { ...saudi, lockDate: "" };
  it("sends only what was changed, so an old page does not reopen a closed period", () => {
    expect(diffBooks(base, { ...base, paymentTermsDays: "14" })).toEqual({ paymentTermsDays: 14 });
    expect(diffBooks(base, base)).toEqual({});
  });
  it("clears the lock date only when the user emptied it", () => {
    expect(diffBooks({ ...base, lockDate: "2026-01-31" }, base)).toEqual({ lockDate: null });
  });
  it("sends an address as one value", () => {
    expect(diffBooks(base, { ...base, address: { ...address, city: "Jeddah" } })).toEqual({ address: { ...address, city: "Jeddah", country: "SA" } });
  });
  it("still sends payment terms that are not a number, for the server to refuse", () => {
    expect(diffBooks(base, { ...base, paymentTermsDays: "" })).toEqual({ paymentTermsDays: NaN });
  });
  it("sends both addresses and the Saudi fields when the country changes", () => {
    const german = { ...base, country: "DE" };
    expect(diffBooks(german, base)).toEqual({
      country: "SA",
      address: { ...address, country: "SA" },
      addressAr: { ...address, city: "الرياض", country: "SA" },
      legalNameAr: "أكمي",
      taxNumber: "300000000000003",
      idType: "CRN",
      idNumber: "1010",
    });
    // The hidden Saudi fields keep what is saved.
    expect(diffBooks(base, german)).toEqual({ country: "DE", address: { ...address, country: "DE" }, taxNumber: "300000000000003", idNumber: "1010" });
  });
});

describe("fieldText", () => {
  const text = (key: string, form = saudi) => fieldText(key, form, "generic");
  it("explains the Saudi rules", () => {
    expect(text("country")).toBe(t("finance.books.error.currency"));
    expect(text("taxNumber")).toBe(t("finance.books.error.taxNumber"));
    expect(text("taxNumber", { ...saudi, country: "DE" })).toBe("generic");
  });
  it("says that a blank field is required, also inside an address", () => {
    expect(text("addressAr.district", { ...saudi, addressAr: { ...address, district: " " } })).toBe(t("errors.required"));
    expect(text("address.city")).toBe("generic");
  });
  it("explains the Indian rules", () => {
    expect(text("country", indian)).toBe(t("finance.books.error.india"));
    expect(text("taxNumber", indian)).toBe(t("finance.books.error.gstin"));
    expect(text("address.postal_code", indian)).toBe(t("finance.address.pinInvalid"));
    for (const key of ["taxNumber", "einvoiceRequired", "address.postal_code", "address.state"]) expect(text(key, { ...emptyBooksForm, country: "IN" })).toBe(t("errors.required"));
  });
  it("keeps the text of a conflict", () => {
    for (const [key, code] of [["quotePrefix", "errors.prefix_used"], ["country", "errors.country_fixed"], ["taxNumber", "errors.registration_fixed"]] as const) {
      expect(fieldText(key, indian, t(code))).toBe(t(code));
    }
  });
  it("explains prefixes and payment terms", () => {
    expect(text("quotePrefix")).toBe(t("finance.books.error.prefix"));
    expect(text("paymentTermsDays")).toBe(t("finance.books.error.terms"));
  });
});

it("finds the financial year in the time zone of the organization", () => {
  const at = new Date("2027-03-31T22:00:00Z");
  expect(currentFiscalYear("UTC", 4, at)).toBe(2026);
  expect(currentFiscalYear("Asia/Riyadh", 4, at)).toBe(2027);
  expect(currentFiscalYear("UTC", 1, at)).toBe(2027);
});

it("shows how the first number will look", () => {
  expect(numberPreview("INV", "2026", "42")).toBe("INV-2026-0042");
  expect(numberPreview("INV", "2026", "00042")).toBe("INV-2026-0042");
  expect(numberPreview("INV", "2026", "12345")).toBe("INV-2026-12345");
  expect(numberPreview("INV", "2026", "")).toBeNull();
  expect(numberPreview("INV", "26", "1")).toBeNull();
});
