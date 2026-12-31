import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { QuoteStatusBadge, quoteState } from "./quote-status";

describe("quoteState", () => {
  it("returns invoiced when an accepted quote has an invoice", () => {
    expect(
      quoteState({
        status: "accepted",
        validUntil: null,
        hasInvoice: true,
        today: "2026-12-31",
      }),
    ).toBe("invoiced");
  });

  it("returns expired when a sent quote is past its validity date", () => {
    expect(
      quoteState({
        status: "sent",
        validUntil: "2026-12-30",
        hasInvoice: false,
        today: "2026-12-31",
      }),
    ).toBe("expired");
  });

  it("remains sent one day before and on the validity date", () => {
    for (const today of ["2026-12-30", "2026-12-31"]) {
      expect(
        quoteState({
          status: "sent",
          validUntil: "2026-12-31",
          hasInvoice: false,
          today,
        }),
      ).toBe("sent");
    }
  });

  it("returns expired one day after the validity date", () => {
    expect(
      quoteState({
        status: "sent",
        validUntil: "2026-12-31",
        hasInvoice: false,
        today: "2027-01-01",
      }),
    ).toBe("expired");
  });

  it("keeps accepted when there is no invoice, even past validity", () => {
    expect(
      quoteState({
        status: "accepted",
        validUntil: "2026-12-01",
        hasInvoice: false,
        today: "2026-12-31",
      }),
    ).toBe("accepted");
  });

  it("keeps draft when past validity date", () => {
    expect(
      quoteState({
        status: "draft",
        validUntil: "2026-12-01",
        hasInvoice: false,
        today: "2026-12-31",
      }),
    ).toBe("draft");
  });

  it("keeps declined status", () => {
    expect(
      quoteState({
        status: "declined",
        validUntil: null,
        hasInvoice: false,
        today: "2026-12-31",
      }),
    ).toBe("declined");
  });
});

describe("QuoteStatusBadge", () => {
  it.each([
    ["draft", "Draft"],
    ["sent", "Sent"],
    ["expired", "Expired"],
    ["accepted", "Accepted"],
    ["declined", "Declined"],
    ["invoiced", "Invoiced"],
  ] as const)("renders %s status text", (state, label) => {
    const html = renderToStaticMarkup(<QuoteStatusBadge state={state} />);
    expect(html).toContain(label);
  });
});