import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { t } from "@orbit/core/i18n";
import { expect, it, vi } from "vitest";
import { BillingProfileForm } from "./billing-profile-form";
import type { BillingInput } from "./billing-profile-values";

const initial: BillingInput = {
  taxNumber: "29ABCDE1234F1Z5",
  email: "customer@example.com",
  paymentTermsDays: "30",
  street: "Main Road",
  buildingNo: "12",
  district: "Dakshina Kannada",
  city: "Mangalore",
  postalCode: "575001",
  state: "KA",
  country: "IN",
};

const render = (country: string, pending = false) =>
  renderToStaticMarkup(
    createElement(BillingProfileForm, {
      initial: { ...initial, country },
      states: [
        { code: "KA", name: "Karnataka" },
        { code: "MH", name: "Maharashtra" },
      ],
      countries: [
        { value: "IN", label: "India" },
        { value: "AE", label: "United Arab Emirates" },
      ],
      checkTaxNumber: () => null,
      pending,
      onSubmit: vi.fn(),
      onCancel: vi.fn(),
    }),
  );

it("shows GSTIN and the state field for India", () => {
  const html = render("IN");

  expect(html).toContain(t("finance.billing.gstin"));
  expect(html).toContain(t("directory.field.region"));
  expect(html).toContain('aria-autocomplete="none"');
});

it("shows the generic tax number label and hides state outside India", () => {
  const html = render("AE");

  expect(html).toContain(t("finance.books.taxNumber"));
  expect(html).not.toContain(t("finance.billing.gstin"));
  expect(html).not.toContain('aria-autocomplete="none"');
});

it("renders the initial billing values", () => {
  const html = render("IN");

  expect(html).toContain("customer@example.com");
  expect(html).toContain("Main Road");
  expect(html).toContain("Mangalore");
  expect(html).toContain("575001");
});

it("renders save and cancel actions", () => {
  const html = render("IN");

  expect(html).toContain(t("common.save"));
  expect(html).toContain(t("common.cancel"));
  expect(html).toContain('type="submit"');
});

it("disables actions while pending", () => {
  const html = render("IN", true);

  expect(html).toContain('disabled=""');
});