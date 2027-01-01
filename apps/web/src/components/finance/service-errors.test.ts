import { describe, expect, it, vi } from "vitest";
import { ConflictError, ValidationError } from "@orbit/core";
import { en, t } from "@orbit/core/i18n";
import { runBooksAction } from "./service-errors";

vi.mock("@/lib/action-result", () => import("../../lib/action-result"));

describe("runBooksAction", () => {
  it("keeps the part of an address in the field name", async () => {
    const issue = { code: "custom" as const, message: "", input: undefined };
    const r = await runBooksAction(async () => {
      throw new ValidationError([{ ...issue, path: ["addressAr", "district"] }, { ...issue, path: ["taxNumber"] }]);
    });
    expect(r).toEqual({ ok: false, fieldErrors: { "addressAr.district": t("errors.invalid"), taxNumber: t("errors.invalid") } });
  });
  it("explains a tax rate name that is taken by a rate with other values", async () => {
    const r = await runBooksAction(async () => {
      throw new ConflictError("tax_rate_name_taken");
    });
    expect(r).toEqual({ ok: false, toast: t("errors.books_tax_rate_name_taken") });
  });
  it("shows a conflict at its fields", async () => {
    const r = await runBooksAction(async () => {
      throw Object.assign(new ConflictError("registration_fixed"), { fields: ["taxNumber", "address.state"] });
    });
    const text = t("errors.registration_fixed");
    expect(r).toEqual({ ok: false, fieldErrors: { taxNumber: text, "address.state": text } });
  });
  it("passes success and other errors on", async () => {
    expect(await runBooksAction(async () => 1)).toEqual({ ok: true, data: 1 });
    await expect(runBooksAction(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
  });
});

it("has a text for every conflict of the Finance service", () => {
  const codes = ["books_exist", "books_locked", "series_used", "series_full", "already_posted", "already_reversed", "account_code_taken", "system_account", "archived", "books_tax_rate_name_taken", "org.tax.manage", "prefix_used", "country_fixed", "registration_fixed"];
  expect(codes.filter((c) => !(`errors.${c}` in en))).toEqual([]);
});
