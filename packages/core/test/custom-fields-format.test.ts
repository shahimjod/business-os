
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

  it("formats money using currency minor units", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "12500", currency: "USD" }, { locale: "en-US" }),
    ).toBe("$125.00");
  });

  it("respects currencies with zero and three decimal places", () => {
    expect(
      formatCustomFieldValue(def("money"), { amount: "12500", currency: "JPY" }, { locale: "en-US" }),
    ).toBe("¥12,500");

    expect(
      formatCustomFieldValue(def("money"), { amount: "12500", currency: "KWD" }, { locale: "en-US" }),
    ).toBe("KWD 12.500");
  });

  it("formats dates", () => {
    expect(formatCustomFieldValue(def("date"), "2026-12-20", { locale: "en-GB" })).toBe("20 Dec 2026");
  });

  it("formats datetimes", () => {
    expect(
      formatCustomFieldValue(def("datetime"), "2026-12-20T10:30:00Z", {
        locale: "en-GB",
        timeZone: "UTC",
      }),
    ).toBe("20 Dec 2026, 10:30");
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

  it("returns an em dash for invalid shapes instead of throwing", () => {
    expect(formatCustomFieldValue(def("date"), 123)).toBe("—");
    expect(formatCustomFieldValue(def("number"), "not a number")).toBe("—");
    expect(formatCustomFieldValue(def("money"), { amount: 100, currency: "USD" })).toBe("—");
    expect(formatCustomFieldValue(def("datetime"), "invalid-date")).toBe("—");
    expect(formatCustomFieldValue(def("multi_select"), "gold")).toBe("—");
  });
});
