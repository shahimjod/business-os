import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { t } from "@orbit/core/i18n";
import { expect, it, vi } from "vitest";
import { BooksFields } from "./books-fields";
import { emptyBooksForm } from "./books-form";

vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
vi.mock("@/components/custom-fields/values", () => import("../custom-fields/values"));

const render = (country: string, savedCountry: string | null, canManageTax = true) =>
  renderToStaticMarkup(createElement(BooksFields, { initial: { ...emptyBooksForm, country }, savedCountry, canManageTax, submitLabel: "Go", save: async () => ({ ok: true as const, data: undefined }), onSaved: () => {} }));

it("says at the country that it cannot change to or from India, and offers nothing to fill in", () => {
  for (const [country, saved] of [["IN", "DE"], ["SA", "IN"]] as const) {
    const html = render(country, saved);
    expect(html).toContain(t("errors.country_fixed"));
    expect(html).toContain('aria-invalid="true"');
    expect(html).not.toContain('type="submit"');
  }
  for (const [country, saved] of [["DE", null], ["DE", "SA"], ["IN", null], ["IN", "IN"]] as const) expect(render(country, saved)).toContain('type="submit"');
});

it("asks an Indian company for State, PIN code, GSTIN and e-invoicing, and others not", () => {
  const texts = [t("finance.address.state"), t("finance.address.pin"), t("finance.books.gstin"), t("finance.books.gstHint"), t("finance.books.einvoice")];
  for (const text of texts) {
    expect(render("IN", null)).toContain(text);
    expect(render("DE", null)).not.toContain(`>${text}<`);
  }
});

it("does not offer setup to somebody who may not create the tax rates", () => {
  expect(render("IN", null, false)).toContain(t("errors.org.tax.manage"));
  expect(render("IN", "IN", false)).not.toContain(t("errors.org.tax.manage"));
});

it("offers the debit note prefix, which may stay empty during setup only", () => {
  expect(render("DE", null)).toContain(t("finance.books.debitNotePrefix"));
  expect(render("DE", null)).toContain(t("finance.books.debitNotePrefixHint"));
  expect(render("DE", "DE")).not.toContain(t("finance.books.debitNotePrefixHint"));
});
