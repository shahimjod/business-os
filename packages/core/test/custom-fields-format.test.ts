import { describe, expect, it } from "vitest";
import { formatCustomFieldValue, type FieldDefinitionLike } from "../src/custom-fields";

const def = (
  type: FieldDefinitionLike["type"],
  extra: Partial<FieldDefinitionLike> = {},
): FieldDefinitionLike => ({
  key: "test_field",
  type,
  required: false,
  options: null,
  archivedAt: null,
  ...extra,
});

describe("formatCustomFieldValue", () => {
  it("formats empty values as an em dash", () => {
    const field = def("text");

    expect(formatCustomFieldValue(field, null)).toBe("—");
    expect(formatCustomFieldValue(field, undefined)).toBe("—");
    expect(formatCustomFieldValue(field, "")).toBe("—");
  });

  it("formats text types as strings", () => {
    expect(formatCustomFieldValue(def("text"), "Hello")).toBe("Hello");
    expect(formatCustomFieldValue(def("long_text"), "Description")).toBe("Description");
    expect(formatCustomFieldValue(def("email"), "a@test.com")).toBe("a@test.com");
    expect(formatCustomFieldValue(def("url"), "https://test.com")).toBe("https://test.com");
    expect(formatCustomFieldValue(def("phone"), "+123456789")).toBe("+123456789");
  });

  it("formats numbers using locale", () => {
    expect(formatCustomFieldValue(def("number"), 12345.5)).toBe("12,345.5");
  });

  it("shows every stored decimal, with thousands separators", () => {
    expect(formatCustomFieldValue(def("number"), 1234567.23456)).toBe("1,234,567.23456");
    expect(formatCustomFieldValue(def("number"), 0.0000001)).toBe("0.0000001");
    expect(formatCustomFieldValue(def("number"), 0.1)).toBe("0.1");
  });

  it("formats zero and decimal numbers correctly", () => {
    expect(formatCustomFieldValue(def("number"), 0)).toBe("0");
    expect(formatCustomFieldValue(def("number"), 1234.5, { locale: "en-GB" })).toBe("1,234.5");
  });

  it("formats money using currency minor units", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "12500", currency: "USD" }, { locale: "en-US" }),
    ).toBe("$125.00");
  });

  it("formats money above 2^53 minor units exactly", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "9007199254740993", currency: "USD" }, { locale: "en-US" }),
    ).toBe("$90,071,992,547,409.93");
  });

  it("rejects money amounts beyond the schema's 18-digit cap", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "9".repeat(400), currency: "USD" }, { locale: "en-US" }),
    ).toBe("—");
  });

  it("formats negative money values", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "-5", currency: "USD" }, { locale: "en-US" }),
    ).toBe("-$0.05");
  });

  it("formats negative zero money values without a minus sign", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "-0", currency: "USD" }, { locale: "en-US" }),
    ).toBe("$0.00");
    expect(
      formatCustomFieldValue(def("money"), { amount: "-000", currency: "USD" }, { locale: "en-US" }),
    ).toBe("$0.00");
  });

  it("respects currencies with zero and three decimal places", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "12500", currency: "JPY" }, { locale: "en-US" }),
    ).toBe("¥12,500");

    expect(
      formatCustomFieldValue(def("money"), { amount: "12500", currency: "KWD" }, { locale: "en-US" }),
    ).toMatch(/^KWD\s12\.500$/);
  });

  it("formats dates", () => {
    expect(formatCustomFieldValue(def("date"), "2026-12-20", { locale: "en-GB" })).toBe("20 Dec 2026");
  });

  it("returns an em dash for invalid dates", () => {
    expect(formatCustomFieldValue(def("date"), "2026-02-30")).toBe("—");
  });

  it("formats datetimes", () => {
    expect(
      formatCustomFieldValue(def("datetime"), "2026-12-20T10:30:00Z", {
        locale: "en-GB",
        timeZone: "UTC",
      }),
    ).toBe("20 Dec 2026, 10:30");
  });

  it("formats datetimes using the specified timezone", () => {
    expect(
      formatCustomFieldValue(def("datetime"), "2026-12-20T23:30:00Z", {
        locale: "en-GB",
        timeZone: "Asia/Dubai",
      }),
    ).toBe("21 Dec 2026, 03:30");
  });

  it("returns an em dash for an invalid timezone", () => {
    expect(
      formatCustomFieldValue(def("datetime"), "2026-12-20T23:30:00Z", {
        locale: "en-GB",
        timeZone: "Bad/Zone",
      }),
    ).toBe("—");
  });

  it("formats booleans", () => {
    expect(formatCustomFieldValue(def("boolean"), true)).toBe("Yes");
    expect(formatCustomFieldValue(def("boolean"), false)).toBe("No");
  });

  it("formats select options including archived options", () => {
    const field = def("select", {
      options: {
        options: [
          { value: "gold", label: "Gold" },
          { value: "bronze", label: "Bronze", archived: true },
        ],
      },
    });

    expect(formatCustomFieldValue(field, "gold")).toBe("Gold");
    expect(formatCustomFieldValue(field, "bronze")).toBe("Bronze");
    expect(formatCustomFieldValue(field, "unknown")).toBe("unknown");
  });

  it("formats select values when options are null", () => {
    expect(formatCustomFieldValue(def("select"), "engineering")).toBe("engineering");
  });

  it("formats multi-select options", () => {
    const field = def("multi_select", {
      options: {
        options: [
          { value: "gold", label: "Gold" },
          { value: "silver", label: "Silver" },
        ],
      },
    });

    expect(formatCustomFieldValue(field, ["gold", "silver"])).toBe("Gold, Silver");
  });

  it("returns an em dash for an empty multi-select array", () => {
    expect(formatCustomFieldValue(def("multi_select"), [])).toBe("—");
  });

  it("returns unknown multi-select values without changing them", () => {
    expect(formatCustomFieldValue(def("multi_select"), ["unknown"])).toBe("unknown");
  });

  it("returns an em dash for invalid shapes instead of throwing", () => {
    expect(formatCustomFieldValue(def("date"), 123)).toBe("—");
    expect(formatCustomFieldValue(def("number"), "not a number")).toBe("—");
    expect(formatCustomFieldValue(def("money"), { amount: 100, currency: "USD" })).toBe("—");
    expect(formatCustomFieldValue(def("datetime"), "invalid-date")).toBe("—");
    expect(formatCustomFieldValue(def("multi_select"), "gold")).toBe("—");
  });
});
