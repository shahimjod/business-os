import { describe, expect, it } from "vitest";
import { t } from "@orbit/core/i18n";
import { textFilterText, textFilterValue, withFilter } from "./filters";

describe("textFilterValue", () => {
  it("reads numbers with the form's comma rule", () => {
    expect(textFilterValue("number", " 1,250.5 ", "")).toEqual({ value: "1250.5" });
    expect(textFilterValue("number", "-3", "")).toEqual({ value: "-3" });
    expect(textFilterValue("number", "1,5", "")).toEqual({ error: t("errors.amount_comma") });
    expect(textFilterValue("number", "abc", "")).toEqual({ error: t("errors.invalid") });
  });

  it("refuses numbers it would round, as the form does, and ones too long for the URL", () => {
    expect(textFilterValue("number", "9007199254740993", "")).toEqual({ error: t("errors.invalid") });
    expect(textFilterValue("number", `0.${"0".repeat(200)}1`, "")).toEqual({ error: t("errors.invalid") });
  });

  it("turns an amount into minor units with its currency, and back", () => {
    expect(textFilterValue("money", "1,250.50", "USD")).toEqual({ value: "USD:125050" });
    expect(textFilterValue("money", "-5", "JPY")).toEqual({ value: "JPY:-5" });
    expect(textFilterValue("money", "12,50", "USD")).toEqual({ error: t("errors.amount_comma") });
    expect(textFilterValue("money", "1.001", "USD")).toEqual({ error: t("errors.invalid") });
    expect(textFilterValue("money", "5", "")).toEqual({ error: t("errors.invalid") });
    expect(textFilterText("money", "USD:125050")).toEqual({ text: "1250.50", currency: "USD" });
    expect(textFilterText("money", "JPY:-5")).toEqual({ text: "-5", currency: "JPY" });
  });

  it("removes the filter for blank input and shows nothing for an unreadable stored value", () => {
    expect(textFilterValue("date", "", "")).toEqual({ value: undefined });
    expect(textFilterValue("number", "  ", "")).toEqual({ value: undefined });
    expect(textFilterText("money", "???:x")).toEqual({ text: "", currency: "" });
  });
});

describe("withFilter", () => {
  it("replaces every entry of the key and drops an emptied list", () => {
    expect(withFilter(["a:1", "tags:x", "tags:y"], "tags", "z")).toEqual(["a:1", "tags:z"]);
    expect(withFilter(["a:1"], "a", undefined)).toBeUndefined();
    expect(withFilter([], "a", "1")).toEqual(["a:1"]);
  });
});
