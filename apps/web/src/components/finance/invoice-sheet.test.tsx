
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { formatMoney } from "@orbit/core/money";
import { InvoiceSheet } from "./invoice-sheet";
import type { InvoiceSheetProps } from "./invoice-sheet";

vi.mock("@/components/module/record-activity", () => ({
  formatDay: (day: string) =>
    new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(day)),
}));

const base: InvoiceSheetProps = {
  title: "tax_invoice",
  status: "issued",
  bilingual: true,
  taxLabels: "vat",
  number: "INV-2026-001",
  issueDate: "2026-12-20",
  supplyDate: "2026-12-22",
  dueDate: "2027-01-20",
  currency: "SAR",

  seller: {
    name: "ABC Technologies",
    nameAr: "شركة التقنية",
    address: {
      street: "King Fahd Road",
      building_no: "10",
      district: "Al Olaya",
      city: "Riyadh",
      postal_code: "12211",
      country: "Saudi Arabia",
    },
    addressAr: {
      street: "طريق الملك فهد",
      city: "الرياض",
      country: "السعودية",
    },
    taxNumber: "300123456700003",
    idNumber: "1012345678",
  },

  customer: {
    name: "XYZ Trading",
    nameAr: "شركة التجارة",
    address: {
      street: "Prince Sultan Road",
      city: "Jeddah",
      country: "Saudi Arabia",
    },
    addressAr: {
      street: "طريق الأمير سلطان",
      city: "جدة",
      country: "السعودية",
    },
    taxNumber: "300987654300003",
    idNumber: "1098765432",
  },

  lines: [
    {
      id: "line-1",
      description: "Laptop",
      descriptionAr: "حاسوب محمول",
      itemCode: "847130",
      unit: "pcs",
      quantity: "2",
      unitPrice: 4000000n,
      ratePercent: "15",
      net: 8000000n,
    },
  ],

  taxes: [
    {
      id: "tax-1",
      name: "Standard VAT",
      taxable: 8000000n,
      reason: null,
      parts: [
        {
          key: "vat",
          ratePercent: "15",
          tax: 1200000n,
        },
      ],
    },
  ],

  net: 8000000n,
  tax: 1200000n,
  total: 9200000n,
  amountInWords: "Nine thousand two hundred SAR only",
  sentences: ["Payment is due within 30 days."],
  signatureLine: true,
  notes: "Thank you for your business.",
  notValidNote: false,
};

function render(props: InvoiceSheetProps = base): string {
  return renderToStaticMarkup(createElement(InvoiceSheet, props));
}

describe("InvoiceSheet", () => {
  it("renders accessible column headers for invoice tables", () => {
  const html = render({
    ...base,
    bilingual: false,
  });

  const headers = html.match(/<th\b[^>]*>/g) ?? [];

  expect(headers.length).toBeGreaterThan(0);
  expect(
    headers.every((header) => /\bscope="col"/.test(header)),
  ).toBe(true);
});
  it("renders an English invoice without Arabic when bilingual is false", () => {
    const html = render({
      ...base,
      bilingual: false,
    });

    expect(html).toContain("Tax invoice");
    expect(html).toContain("ABC Technologies");
    expect(html).toContain("XYZ Trading");
    expect(html).not.toContain('lang="ar"');
    expect(html).not.toContain("شركة التقنية");
  });

  it("renders Saudi invoice in English and Arabic", () => {
    const html = render({
      ...base,
      bilingual: true,
    });

    expect(html).toContain("Tax invoice");
    expect(html).toContain("شركة التقنية");
    expect(html).toContain("شركة التجارة");
    expect(html).toContain("حاسوب محمول");
    expect(html).toContain('lang="ar"');
    expect(html).toContain('dir="rtl"');
  });

  it("does not show Indian GST labels on a Saudi VAT invoice", () => {
    const html = render({
      ...base,
      taxLabels: "vat",
    });

    expect(html).toContain("VAT");
    expect(html).not.toContain("GSTIN");
  });

  it("renders Indian GST invoice without Arabic", () => {
    const html = render({
      ...base,
      bilingual: false,
      taxLabels: "gst",
      currency: "INR",
      seller: {
        name: "ABC Technologies India",
        address: {
          street: "MG Road",
          city: "Bengaluru",
          country: "India",
          state: { code: "29", name: "Karnataka" },
        },
        taxNumber: "29ABCDE1234F1Z5",
        idNumber: "ABCDE1234F",
        idLabel: "cin",
      },
      customer: {
        name: "XYZ Trading India",
        address: {
          street: "Brigade Road",
          city: "Bengaluru",
          country: "India",
          state: { code: "29", name: "Karnataka" },
        },
        taxNumber: "29XYZDE1234F1Z5",
      },
      placeOfSupply: { code: "29", name: "Karnataka" },
    });

    expect(html).toContain("GSTIN");
    expect(html).toContain("CIN");
    expect(html).toContain("Karnataka");
    expect(html).toContain("29");
    expect(html).not.toContain('lang="ar"');
  });

  it("renders CGST 9% and SGST 9% for same-state supply", () => {
    const html = render({
      ...base,
      bilingual: false,
      taxLabels: "gst",
      taxes: [
        {
          id: "gst-1",
          name: "GST",
          taxable: 1000000n,
          reason: null,
          parts: [
            { key: "cgst", ratePercent: "9", tax: 90000n },
            { key: "sgst", ratePercent: "9", tax: 90000n },
          ],
        },
      ],
    });

    expect(html).toContain("CGST");
    expect(html).toContain("SGST");
    expect(html).toContain("9%");
  });

  it("renders IGST 18% for interstate supply", () => {
    const html = render({
      ...base,
      bilingual: false,
      taxLabels: "gst",
      taxes: [
        {
          id: "gst-2",
          name: "GST",
          taxable: 1000000n,
          reason: null,
          parts: [
            { key: "igst", ratePercent: "18", tax: 180000n },
          ],
        },
      ],
    });

    expect(html).toContain("IGST");
    expect(html).toContain("18%");
  });

  it("shows HSN/SAC and Unit columns when line values exist", () => {
    const html = render({
      ...base,
      bilingual: false,
    });

    expect(html).toContain("HSN/SAC");
    expect(html).toContain("Unit");
    expect(html).toContain("847130");
    expect(html).toContain("pcs");
  });

  it("hides HSN/SAC and Unit columns when no line has those values", () => {
    const html = render({
      ...base,
      bilingual: false,
      lines: [
        {
          id: "line-1",
          description: "Consulting service",
          quantity: "1",
          unitPrice: 100000n,
          ratePercent: "0",
          net: 100000n,
        },
      ],
    });

    expect(html).not.toContain("HSN/SAC");
    expect(html).not.toContain(">Unit<");
  });

  it("shows No when reverse charge is false", () => {
    const html = render({
      ...base,
      bilingual: false,
      reverseCharge: false,
    });

    expect(html).toContain("Reverse charge");
    expect(html).toContain("No");
  });

  it("hides reverse charge row when the prop is undefined", () => {
    const html = render({
      ...base,
      reverseCharge: undefined,
    });

    expect(html).not.toContain("Reverse charge");
  });

  it("renders Bill of supply title without an empty tax breakdown", () => {
  const html = render({
    ...base,
    title: "bill_of_supply",
    tax: 0n,
    total: 8000000n,
    taxes: [],
  });

  expect(html).toContain("Bill of supply");

  // The invoice line table remains, but the tax breakdown table is hidden.
  expect(html.match(/<table\b/g) ?? []).toHaveLength(1);
});
  it("renders Debit note title and original invoice details", () => {
    const html = render({
      ...base,
      title: "debit_note",
      note: {
        originalNumber: "INV-2026-001",
        originalDate: "2026-12-10",
        reason: "Additional charges",
        rounding: 0n,
        amountDue: null,
      },
    });

    expect(html).toContain("Debit note");
    expect(html).toContain("Original invoice");
    expect(html).toContain("INV-2026-001");
    expect(html).toContain("Additional charges");
    expect(html).not.toContain("Amount due");
    expect(html).not.toContain("Rounding");
  });

  it("renders credit note details and hides zero rounding", () => {
    const html = render({
      ...base,
      title: "credit_note",
      note: {
        originalNumber: "INV-2026-001",
        originalDate: "2026-12-10",
        reason: "Product returned",
        rounding: 0n,
        amountDue: 500000n,
      },
    });

    expect(html).toContain("Credit note");
    expect(html).toContain("INV-2026-001");
    expect(html).toContain("Product returned");
    expect(html).not.toContain("Rounding");
    expect(html).toContain("Amount due");
  });

  it("shows Draft and hides invoice number for draft invoices", () => {
    const html = render({
      ...base,
      status: "draft",
      number: "INV-2026-001",
    });

    expect(html).toContain("Draft");
    expect(html).not.toContain("INV-2026-001");
  });

  it("hides supply date when it equals issue date", () => {
    const html = render({
      ...base,
      supplyDate: base.issueDate,
    });

    expect(html).not.toContain("Supply date");
  });

  it("shows the reason for a zero-percent tax row", () => {
    const html = render({
      ...base,
      taxes: [
        {
          id: "tax-zero",
          name: "Zero-rated VAT",
          taxable: 500000n,
          reason: "Export of goods",
          parts: [
            { key: "vat", ratePercent: "0", tax: 0n },
          ],
        },
      ],
    });

    expect(html).toContain("0%");
    expect(html).toContain("Export of goods");
  });

  it("does not render empty optional seller and customer labels", () => {
    const html = render({
      ...base,
      bilingual: false,
      seller: {
        name: "ABC Technologies",
        address: null,
      },
      customer: {
        name: "XYZ Trading",
        address: null,
      },
    });

    expect(html).not.toContain("GSTIN");
    expect(html).not.toContain("Tax number");
    expect(html).not.toContain("Identification number");
    expect(html).not.toContain("Address");
  });

  it("formats KWD using three decimal places", () => {
    const html = render({
      ...base,
      currency: "KWD",
      lines: [
        {
          ...base.lines[0],
          unitPrice: 1234n,
          net: 1234n,
        },
      ],
      net: 1234n,
      tax: 0n,
      total: 1234n,
    });

    const expected = formatMoney({
      amount: 1234n,
      currency: "KWD",
    });

    expect(html).toContain(expected);
    expect(expected).toMatch(/1\.234/);
  });

  it("formats JPY without decimal places", () => {
    const html = render({
      ...base,
      currency: "JPY",
      lines: [
        {
          ...base.lines[0],
          unitPrice: 1234n,
          net: 1234n,
        },
      ],
      net: 1234n,
      tax: 0n,
      total: 1234n,
    });

    const expected = formatMoney({
      amount: 1234n,
      currency: "JPY",
    });

    expect(html).toContain(expected);
    expect(expected).not.toMatch(/\.00/);
  });

  it("renders amount in words", () => {
    const html = render({
      ...base,
      bilingual: false,
      amountInWords: "Nine thousand two hundred SAR only",
    });

    expect(html).toContain("Nine thousand two hundred SAR only");
  });

  it("renders additional sentences", () => {
    const html = render({
      ...base,
      bilingual: false,
      sentences: [
        "Payment is due within 30 days.",
        "Goods once sold cannot be returned.",
      ],
    });

    expect(html).toContain("Payment is due within 30 days.");
    expect(html).toContain("Goods once sold cannot be returned.");
  });

  it("renders the authorised signatory line when requested", () => {
    const html = render({
      ...base,
      bilingual: false,
      signatureLine: true,
    });

    expect(html).toContain("Authorised signatory");
  });

  it("does not render the signatory line when disabled", () => {
    const html = render({
      ...base,
      bilingual: false,
      signatureLine: false,
    });

    expect(html).not.toContain("Authorised signatory");
  });

  it("renders HTML-like descriptions as plain text", () => {
    const html = render({
      ...base,
      bilingual: false,
      lines: [
        {
          ...base.lines[0],
          description: "<b>x</b>",
        },
      ],
    });

    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
  });

  it("shows the invalid tax invoice warning when requested", () => {
    const html = render({
      ...base,
      bilingual: false,
      notValidNote: true,
    });

    expect(html).toContain("Not a valid tax invoice");
  });

  it("renders optional notes when provided", () => {
    const html = render({
      ...base,
      bilingual: false,
    });

    expect(html).toContain("Notes");
    expect(html).toContain("Thank you for your business.");
  });
});
