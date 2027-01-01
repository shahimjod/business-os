import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PaymentForm } from "./payment-form";

const baseProps = {
  balanceDue: 16500n,
  currency: "USD",
  today: "2026-12-31",
  allowWithheld: true,
  accounts: [
    { id: "bank-1", name: "Main bank" },
    { id: "cash-1", name: "Cash account" },
  ],
  pending: false,
  onSubmit: vi.fn(),
  onCancel: vi.fn(),
};

function render(overrides: Partial<typeof baseProps> = {}) {
  return renderToStaticMarkup(
    <PaymentForm {...baseProps} {...overrides} />,
  );
}

it("starts with today's date and the full balance", () => {
  const html = render();

  expect(html).toContain('type="date"');
  expect(html).toContain('value="2026-12-31"');
  expect(html).toContain('value="165.00"');
});

it("renders the account selector", () => {
  const html = render();

  expect(html).toContain('role="combobox"');
  expect(html).toContain("Deposit account");
});

it("shows the remaining balance", () => {
  const html = render();

  expect(html).toContain("Still open:");
});

it("shows the TDS field and explanation when withholding is allowed", () => {
  const html = render({ allowWithheld: true });

  expect(html).toContain("TDS withheld");
  expect(html).toContain("Tax deducted at source");
});

it("hides the TDS field when withholding is not allowed", () => {
  const html = render({ allowWithheld: false });

  expect(html).not.toContain("TDS withheld");
  expect(html).not.toContain("Tax deducted at source");
});

it("disables the submit button while pending", () => {
  const html = render({ pending: true });

  expect(html).toMatch(
    /<button[^>]*disabled=""[^>]*>[\s\S]*?Record payment/,
  );
});

it("provides labelled date, amount, account, method and reference fields", () => {
  const html = render();

  expect(html).toContain("Payment date");
  expect(html).toContain("Amount received");
  expect(html).toContain("Deposit account");
  expect(html).toContain("Payment method");
  expect(html).toContain("Reference");
  expect(html).toContain("<label");
});

it("renders the payment method selector", () => {
  const html = render();

  expect(html.match(/role="combobox"/g)).toHaveLength(2);
  expect(html).toContain("Payment method");
});

it("provides save and cancel actions", () => {
  const html = render();

  expect(html).toContain("Record payment");
  expect(html).toContain("Cancel");
});

it("keeps the cancel action available while pending", () => {
  const html = render({ pending: true });

  expect(html).toContain("Cancel");
});
