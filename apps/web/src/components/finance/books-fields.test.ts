import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { t } from "@orbit/core/i18n";
import { expect, it, vi } from "vitest";
import { BooksFields } from "./books-fields";
import { emptyBooksForm } from "./books-form";

vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
vi.mock("@/components/custom-fields/values", () => import("../custom-fields/values"));

const render = (country: string, savedCountry: string | null) =>
  renderToStaticMarkup(createElement(BooksFields, { initial: { ...emptyBooksForm, country }, savedCountry, canManageTax: true, submitLabel: "Go", save: async () => ({ ok: true as const, data: undefined }), onSaved: () => {} }));

it("says at the country that Indian books are not available, and offers nothing to fill in", () => {
  for (const saved of [null, "DE"]) {
    const html = render("IN", saved);
    expect(html).toContain(t("finance.books.error.india"));
    expect(html).toContain('aria-invalid="true"');
    expect(html).not.toContain('type="submit"');
  }
  expect(render("DE", null)).toContain('type="submit"');
});
