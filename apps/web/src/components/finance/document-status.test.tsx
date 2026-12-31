
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { invoiceState, issuedLate, InvoiceStatusBadge } from "./document-status";

describe("invoiceState", () => {
  const base = {
    status: "issued" as const,
    total: 50_000n,
    paid: 0n,
    credited: 0n,
    balanceDue: 50_000n,
    dueDate: "2026-12-25",
    today: "2026-12-20",
  };

  it("returns draft before checking payment or dates", () => {
    expect(invoiceState({ ...base, status: "draft", today: "2027-01-01" })).toBe("draft");
  });

  it("returns credited when the full invoice is credited", () => {
    expect(invoiceState({
      ...base,
      credited: 50_000n,
      balanceDue: 0n,
      today: "2027-01-01",
    })).toBe("credited");
  });

  it("returns paid when the balance is zero", () => {
    expect(invoiceState({ ...base, paid: 50_000n, balanceDue: 0n })).toBe("paid");
  });

  it("returns paid when the balance is negative", () => {
    expect(invoiceState({ ...base, balanceDue: -1n })).toBe("paid");
  });

  it("returns overdue only after the due date", () => {
    expect(invoiceState({ ...base, today: "2026-12-25" })).toBe("open");
    expect(invoiceState({ ...base, today: "2026-12-26" })).toBe("overdue");
  });

  it("returns partlyPaid when some amount is paid and the invoice is not overdue", () => {
    expect(invoiceState({ ...base, paid: 20_000n, balanceDue: 30_000n })).toBe("partlyPaid");
  });

  it("returns overdue before partlyPaid when a partially paid invoice is late", () => {
    expect(invoiceState({
      ...base,
      paid: 20_000n,
      balanceDue: 30_000n,
      today: "2026-12-26",
    })).toBe("overdue");
  });

  it("returns open when nothing is paid and the due date has not passed", () => {
    expect(invoiceState(base)).toBe("open");
  });

  it("returns paid for a zero-total invoice with no balance due", () => {
    expect(invoiceState({
      ...base,
      total: 0n,
      balanceDue: 0n,
    })).toBe("paid");
  });

  it("compares large bigint amounts without converting them to numbers", () => {
    expect(invoiceState({
      ...base,
      total: 9007199254740993n,
      paid: 9007199254740992n,
      balanceDue: 1n,
    })).toBe("partlyPaid");
  });

  it("does not mark an invoice credited when credited amount is one below total", () => {
    expect(invoiceState({
      ...base,
      total: 9007199254740993n,
      credited: 9007199254740992n,
      balanceDue: 1n,
    })).toBe("open");
  });
});

describe("issuedLate", () => {
  it("is not late when issued on the 15th of the following month", () => {
    expect(issuedLate("2026-12-31", "2027-01-15")).toBe(false);
  });

  it("is late when issued after the 15th of the following month", () => {
    expect(issuedLate("2026-12-31", "2027-01-16")).toBe(true);
  });

  it("is not late when issued in the same month", () => {
    expect(issuedLate("2026-12-01", "2026-12-20")).toBe(false);
  });

  it("handles the December-to-January year boundary", () => {
    expect(issuedLate("2025-12-20", "2026-01-16")).toBe(true);
  });
});

describe("InvoiceStatusBadge", () => {
  it("renders the translated label for every invoice state", () => {
    const expected = [
      ["draft", "Draft"],
      ["open", "Open"],
      ["partlyPaid", "Partly paid"],
      ["paid", "Paid"],
      ["overdue", "Overdue"],
      ["credited", "Credited"],
    ] as const;

    for (const [state, label] of expected) {
      const html = renderToStaticMarkup(
        createElement(InvoiceStatusBadge, { state }),
      );
      expect(html).toContain(label);
    }
  });
});
