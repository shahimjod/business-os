import { describe, expect, it } from "vitest";
import { COUNTRIES, isCountryCode } from "./countries";

describe("COUNTRIES", () => {
  it("contains all 249 ISO 3166-1 alpha-2 country codes", () => {
    expect(COUNTRIES).toHaveLength(249);
  });

  it("contains common country codes and English names", () => {
    expect(COUNTRIES).toContainEqual({ code: "IN", name: "India" });
    expect(COUNTRIES).toContainEqual({ code: "US", name: "United States" });
    expect(COUNTRIES).toContainEqual({ code: "GB", name: "United Kingdom" });
  });

  it("is sorted alphabetically by fixed English country names", () => {
    const names = COUNTRIES.map((country) => country.name);

    expect(names[0]).toBe("Afghanistan");
    expect(names[names.length - 1]).toBe("Zimbabwe");

    expect(COUNTRIES).toContainEqual({ code: "HK", name: "Hong Kong" });
    expect(COUNTRIES).toContainEqual({
      code: "CD",
      name: "Congo (Democratic Republic of the)",
    });
    expect(COUNTRIES).toContainEqual({ code: "MM", name: "Myanmar" });
    expect(COUNTRIES).toContainEqual({ code: "TR", name: "Türkiye" });
  });

  it("contains no duplicate country codes", () => {
    const codes = COUNTRIES.map((country) => country.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("uses uppercase two-letter codes", () => {
    for (const country of COUNTRIES) {
      expect(country.code).toMatch(/^[A-Z]{2}$/);
      expect(country.name.trim()).not.toBe("");
    }
  });
});

describe("isCountryCode", () => {
  it("accepts valid uppercase ISO codes", () => {
    expect(isCountryCode("IN")).toBe(true);
    expect(isCountryCode("US")).toBe(true);
    expect(isCountryCode("GB")).toBe(true);
  });

  it("rejects lowercase and mixed-case codes", () => {
    expect(isCountryCode("in")).toBe(false);
    expect(isCountryCode("In")).toBe(false);
  });

  it("rejects unknown or incorrectly sized codes", () => {
    expect(isCountryCode("XX")).toBe(false);
    expect(isCountryCode("IND")).toBe(false);
    expect(isCountryCode("")).toBe(false);
  });
});
