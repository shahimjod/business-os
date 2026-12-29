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
  type: "invoice",
  status: "issued",
  bilingual: false,
  number: "INV-2026-001",
  issueDate: "2026-12-20",
  supplyDate: "2026-12-22",
  dueDate: "2027-01-20",
  currency: "SAR",

  seller: {
    name: "ABC Technologies",
    address: {
      street: "King Fahd Road",
      building_no: "10",
      district: "Al Olaya",
      city: "Riyadh",
      postal_code: "12211",
      country: "Saudi Arabia",
    },
    taxNumber: "300123456700003",
    idNumber: "1012345678",
  },

  customer: {
    name: "XYZ Trading",
    address: {
      street: "Prince Sultan Road",
      city: "Jeddah",
      country: "Saudi Arabia",
    },
    taxNumber: "300987654300003",
    idNumber: "1098765432",
  },

  lines: [
    {
      id: "line-1",
      description: "Laptop",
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
      ratePercent: "15",
      taxable: 8000000n,
      tax: 1200000n,
      reason: null,
    },
  ],

  net: 8000000n,
  tax: 1200000n,
  total: 9200000n,
  notes: "Thank you for your business.",
  notValidNote: false,
};

function render(props: InvoiceSheetProps = base): string {
  return renderToStaticMarkup(
    createElement(InvoiceSheet, props),
  );
}

describe("InvoiceSheet", () => {
  it("renders an English invoice without Arabic text", () => {
    const html = render();

    expect(html).toContain("Tax invoice");
    expect(html).toContain("ABC Technologies");
    expect(html).toContain("XYZ Trading");
    expect(html).not.toContain('lang="ar"');
  });

  it("renders English and Arabic for a bilingual invoice", () => {
    const html = render({
      ...base,
      bilingual: true,
      seller: {
        ...base.seller,
        nameAr: "شركة التقنية",
        addressAr: {
          street: "طريق الملك فهد",
          city: "الرياض",
          country: "السعودية",
        },
      },
      customer: {
        ...base.customer,
        nameAr: "شركة التجارة",
      },
      lines: [
        {
          ...base.lines[0],
          descriptionAr: "حاسوب محمول",
        },
      ],
    });

    expect(html).toContain("Tax invoice");
    expect(html).toContain("فاتورة ضريبية");
    expect(html).toContain("شركة التقنية");
    expect(html).toContain("شركة التجارة");
    expect(html).toContain("حاسوب محمول");
    expect(html).toContain('lang="ar"');
    expect(html).toContain('dir="rtl"');
  });

  it("shows Draft and hides the invoice number for draft invoices", () => {
    const html = render({
      ...base,
      status: "draft",
      number: "INV-2026-001",
    });

    expect(html).toContain("Draft");
    expect(html).not.toContain("INV-2026-001");
  });

  it("renders credit note details", () => {
    const html = render({
      ...base,
      type: "credit_note",
      creditNote: {
        originalNumber: "INV-2026-001",
        reason: "Product returned",
        rounding: 100n,
        amountDue: 500000n,
      },
    });

    expect(html).toContain("Credit note");
    expect(html).toContain("Original invoice");
    expect(html).toContain("INV-2026-001");
    expect(html).toContain("Product returned");
    expect(html).toContain("Rounding");
    expect(html).toContain("Amount due");
  });

  it("hides rounding when the rounding amount is zero", () => {
    const html = render({
      ...base,
      type: "credit_note",
      creditNote: {
        originalNumber: "INV-2026-001",
        reason: "Returned goods",
        rounding: 0n,
        amountDue: 500000n,
      },
    });

    expect(html).toContain("Amount due");
    expect(html).not.toContain("Rounding");
  });

  it("hides the supply date when it equals the issue date", () => {
    const html = render({
      ...base,
      supplyDate: base.issueDate,
    });

    expect(html).not.toContain("Supply date");
  });

  it("shows the reason for a zero-percent VAT row", () => {
    const html = render({
      ...base,
      taxes: [
        {
          id: "tax-zero",
          name: "Zero-rated VAT",
          ratePercent: "0",
          taxable: 500000n,
          tax: 0n,
          reason: "Export of goods",
        },
      ],
    });

    expect(html).toContain("0%");
    expect(html).toContain("Export of goods");
  });

  it("does not render empty optional seller and customer labels", () => {
    const html = render({
      ...base,
      seller: {
        name: "ABC Technologies",
        address: null,
      },
      customer: {
        name: "XYZ Trading",
        address: null,
      },
    });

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

  it("renders HTML-like descriptions as plain text", () => {
    const html = render({
      ...base,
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
      notValidNote: true,
    });

    expect(html).toContain("Not a valid tax invoice");
  });

  it("renders optional notes when provided", () => {
    const html = render();

    expect(html).toContain("Notes");
    expect(html).toContain("Thank you for your business.");
  });
});
